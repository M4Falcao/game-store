import asyncio
import io
import json
import os
import re
import time
import uuid
from collections import defaultdict
from contextlib import asynccontextmanager
from pathlib import Path
from typing import Any

import qrcode
from fastapi import FastAPI, HTTPException, Query, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, Response
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel
from sqlalchemy import delete, select

from backend.database import AsyncSessionLocal, engine, init_db
from backend.games.base import GameError
from backend.games.registry import GAME_REGISTRY, get_game
from backend.models import GameNightEntry, Match, MatchEvent, Player, Room, RoomMember, SavedScoreboard, utcnow
from backend.ws_manager import manager

FRONTEND_DIR = Path(__file__).resolve().parent.parent / "frontend"

# Uma ação por vez em cada sala: o estado é lido, alterado e gravado inteiro, então
# jogadas simultâneas (ex: todos respondendo no Quiz) se sobrescreveriam sem isto.
_room_locks: dict[str, asyncio.Lock] = defaultdict(asyncio.Lock)


@asynccontextmanager
async def lifespan(_: FastAPI):
    _room_locks.clear()
    await init_db()
    yield
    await engine.dispose()


app = FastAPI(title="MANGUE // Game Store", lifespan=lifespan)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


class LoginRequest(BaseModel):
    name: str = ""
    player_id: str | None = None
    avatar: str | None = None


async def _find_player_active_room(session, player_id: str) -> str | None:
    """Return room_id if the player is currently a participant in an active match."""
    res = await session.execute(select(Room).where(Room.active_match_id.is_not(None)))
    rooms = res.scalars().all()
    for room in rooms:
        match_res = await session.execute(select(Match).where(Match.id == room.active_match_id))
        match = match_res.scalar_one_or_none()
        if match and match.status == "in_progress":
            state = json.loads(match.state_json)
            if any(p["id"] == player_id for p in state.get("players", [])):
                return room.id
    return None


@app.post("/api/auth/login")
async def auth_login(req: LoginRequest) -> dict[str, Any]:
    clean_name = req.name.strip()[:32]
    norm_name = clean_name.lower()

    async with AsyncSessionLocal() as session:
        player: Player | None = None

        # 1. Try existing player_id first
        if req.player_id:
            res = await session.execute(select(Player).where(Player.id == req.player_id))
            player = res.scalar_one_or_none()

        # 2. If player_id not recognized, fall back to recognizing by name
        if player is None:
            if not clean_name:
                raise HTTPException(status_code=400, detail="Digite seu nome para entrar.")
            res = await session.execute(select(Player).where(Player.name_normalized == norm_name))
            player = res.scalar_one_or_none()
            if player is None:
                player = Player(
                    id=str(uuid.uuid4()),
                    name=clean_name,
                    name_normalized=norm_name,
                )
                session.add(player)
            else:
                player.last_seen = utcnow()
        else:
            # Player_id was found; if a different name was provided, either switch to that existing player or rename
            if clean_name and norm_name != player.name_normalized:
                res = await session.execute(select(Player).where(Player.name_normalized == norm_name))
                other = res.scalar_one_or_none()
                if other is not None:
                    player = other
                    player.last_seen = utcnow()
                else:
                    player.name = clean_name
                    player.name_normalized = norm_name
                    player.last_seen = utcnow()
            else:
                player.last_seen = utcnow()

        if req.avatar and req.avatar.strip():
            player.avatar = req.avatar.strip()[:16]

        await session.commit()
        active_room_id = await _find_player_active_room(session, player.id)

        return {
            "player_id": player.id,
            "name": player.name,
            "avatar": player.avatar or "🦊",
            "active_room_id": active_room_id,
        }


async def _build_games_catalog() -> list[dict[str, Any]]:
    async with AsyncSessionLocal() as session:
        items: list[dict[str, Any]] = []
        for game_type, game in GAME_REGISTRY.items():
            room_res = await session.execute(select(Room).where(Room.id == game_type))
            room = room_res.scalar_one_or_none()

            members_res = await session.execute(
                select(RoomMember, Player)
                .join(Player, RoomMember.player_id == Player.id)
                .where(RoomMember.room_id == game_type)
            )
            rows = members_res.all()
            online_count = sum(1 for m, _ in rows if manager.is_player_online(game_type, m.player_id))
            host_name = None
            if room and room.host_player_id:
                for _, p in rows:
                    if p.id == room.host_player_id:
                        host_name = p.name
                        break
                if host_name is None:
                    hp = await session.execute(select(Player).where(Player.id == room.host_player_id))
                    host_obj = hp.scalar_one_or_none()
                    if host_obj:
                        host_name = host_obj.name

            match_status = None
            match_players_count = 0
            if room and room.active_match_id:
                m_res = await session.execute(select(Match).where(Match.id == room.active_match_id))
                m_obj = m_res.scalar_one_or_none()
                if m_obj:
                    match_status = m_obj.status
                    state = json.loads(m_obj.state_json)
                    match_players_count = len(state.get("players", []))

            items.append(
                {
                    **game.metadata(),
                    "room_id": game_type,
                    "online_count": online_count,
                    "member_count": len(rows),
                    "host_name": host_name,
                    "has_active_match": bool(room and room.active_match_id),
                    "match_status": match_status,
                    "match_players_count": match_players_count,
                }
            )
        return items


@app.get("/api/games")
async def list_games() -> dict[str, Any]:
    return {"games": await _build_games_catalog()}


@app.get("/api/local/content")
async def local_content() -> dict[str, Any]:
    """Conteúdo dos jogos para o Modo Sala (um celular só, roda no navegador)."""
    from backend.games.artista_falso import ARTISTA_FALSO_WORDS
    from backend.games.ito import ITO_THEMES
    from backend.games.sintonia import SINTONIA_PAIRS

    return {
        "ito_themes": list(ITO_THEMES),
        "sintonia_pairs": [list(p) for p in SINTONIA_PAIRS],
        "artista_words": [list(w) for w in ARTISTA_FALSO_WORDS],
    }


def _read_public_url() -> str | None:
    root = FRONTEND_DIR.parent
    # 1. Check PUBLIC_URL in .env (for fixed Cloudflare domains)
    env_file = root / ".env"
    if env_file.exists():
        for raw_line in env_file.read_text(encoding="utf-8", errors="ignore").splitlines():
            line = raw_line.strip()
            if line.startswith("PUBLIC_URL="):
                val = line.split("=", 1)[1].strip().strip('"').strip("'").rstrip("/")
                if val:
                    return val
    # 2. Check .public_url written automatically by start_tunnel.ps1 / print_qr.py
    pub_file = root / ".public_url"
    if pub_file.exists():
        val = pub_file.read_text(encoding="utf-8", errors="ignore").strip().rstrip("/")
        if val:
            return val
    return None


@app.get("/api/public-url")
async def get_public_url() -> dict[str, Any]:
    return {"public_url": _read_public_url()}


@app.get("/api/qr")
async def generate_qr(url: str = Query(..., min_length=1, max_length=512)) -> Response:
    qr = qrcode.QRCode(border=2, box_size=10)
    qr.add_data(url)
    qr.make(fit=True)
    img = qr.make_image(fill_color="#111111", back_color="#ffffff")
    buf = io.BytesIO()
    img.save(buf, format="PNG")
    return Response(content=buf.getvalue(), media_type="image/png")


class SaveScoreboardRequest(BaseModel):
    name: str
    entries: list[dict[str, Any]] = []


@app.get("/api/scoreboards")
async def list_scoreboards() -> dict[str, Any]:
    async with AsyncSessionLocal() as session:
        res = await session.execute(select(SavedScoreboard).order_by(SavedScoreboard.updated_at.desc()))
        boards = res.scalars().all()
        return {
            "scoreboards": [
                {
                    "id": b.id,
                    "name": b.name,
                    "entries": json.loads(b.entries_json or "[]"),
                    "updated_at": b.updated_at.isoformat() if b.updated_at else None,
                }
                for b in boards
            ]
        }


@app.post("/api/scoreboards")
async def save_scoreboard(req: SaveScoreboardRequest) -> dict[str, Any]:
    clean_name = " ".join(req.name.strip().split())
    if not clean_name:
        raise HTTPException(status_code=400, detail="Digite um nome para salvar o placar.")
    if len(clean_name) > 80:
        clean_name = clean_name[:80].strip()
    norm = clean_name.lower()

    sanitized_entries: list[dict[str, Any]] = []
    for item in (req.entries or [])[:40]:
        if not isinstance(item, dict):
            continue
        ename = str(item.get("name", "")).strip()[:40]
        if not ename:
            continue
        try:
            escore = int(item.get("score", 0))
        except (TypeError, ValueError):
            escore = 0
        sanitized_entries.append(
            {
                "id": str(item.get("id") or str(uuid.uuid4())[:8]),
                "name": ename,
                "score": escore,
                "color": str(item.get("color") or "#ffd23f"),
            }
        )

    async with AsyncSessionLocal() as session:
        res = await session.execute(select(SavedScoreboard).where(SavedScoreboard.name_normalized == norm))
        board = res.scalar_one_or_none()
        if board is None:
            board = SavedScoreboard(
                id=str(uuid.uuid4()),
                name=clean_name,
                name_normalized=norm,
                entries_json=json.dumps(sanitized_entries, ensure_ascii=False),
            )
            session.add(board)
        else:
            board.name = clean_name
            board.entries_json = json.dumps(sanitized_entries, ensure_ascii=False)
            board.updated_at = utcnow()
        await session.commit()
        return {
            "id": board.id,
            "name": board.name,
            "entries": sanitized_entries,
            "updated_at": board.updated_at.isoformat() if board.updated_at else None,
        }


@app.delete("/api/scoreboards/{scoreboard_id}")
async def delete_scoreboard(scoreboard_id: str) -> dict[str, Any]:
    async with AsyncSessionLocal() as session:
        res = await session.execute(select(SavedScoreboard).where(SavedScoreboard.id == scoreboard_id))
        board = res.scalar_one_or_none()
        if board is None:
            raise HTTPException(status_code=404, detail="Placar salvo não encontrado.")
        await session.delete(board)
        await session.commit()
        return {"ok": True}


class GameNightAwardRequest(BaseModel):
    names: list[str] = []
    points: int = 1
    avatars: dict[str, str] = {}


@app.get("/api/game-night")
async def get_game_night() -> dict[str, Any]:
    async with AsyncSessionLocal() as session:
        res = await session.execute(
            select(GameNightEntry).order_by(GameNightEntry.points.desc(), GameNightEntry.wins.desc(), GameNightEntry.name.asc())
        )
        rows = res.scalars().all()
        return {
            "entries": [
                {
                    "id": r.id,
                    "name": r.name,
                    "avatar": r.avatar or "🦊",
                    "points": r.points,
                    "wins": r.wins,
                }
                for r in rows
            ]
        }


@app.post("/api/game-night/award")
async def award_game_night(req: GameNightAwardRequest) -> dict[str, Any]:
    pts = max(-100, min(100, int(req.points)))
    clean_names = [n.strip()[:40] for n in req.names if n and n.strip()]
    if not clean_names:
        raise HTTPException(status_code=400, detail="Informe pelo menos 1 nome.")

    async with AsyncSessionLocal() as session:
        for name in clean_names:
            norm = name.lower()
            res = await session.execute(select(GameNightEntry).where(GameNightEntry.name_normalized == norm))
            entry = res.scalar_one_or_none()
            avatar = (req.avatars or {}).get(name) or (req.avatars or {}).get(norm)
            if not avatar:
                p_res = await session.execute(select(Player).where(Player.name_normalized == norm))
                p_obj = p_res.scalar_one_or_none()
                avatar = p_obj.avatar if p_obj and p_obj.avatar else "🦊"
            if entry is None:
                entry = GameNightEntry(
                    id=str(uuid.uuid4()),
                    name=name,
                    name_normalized=norm,
                    avatar=avatar,
                    points=max(0, pts),
                    wins=1 if pts > 0 else 0,
                )
                session.add(entry)
            else:
                entry.points = max(0, entry.points + pts)
                if pts > 0:
                    entry.wins += 1
                if avatar:
                    entry.avatar = avatar
                entry.updated_at = utcnow()
        await session.commit()
    return await get_game_night()


@app.post("/api/game-night/reset")
async def reset_game_night() -> dict[str, Any]:
    async with AsyncSessionLocal() as session:
        await session.execute(delete(GameNightEntry))
        await session.commit()
    return {"entries": []}


async def _broadcast_hub_update() -> None:
    catalog = await _build_games_catalog()
    await manager.broadcast_hub({"type": "hub_state", "games": catalog})


async def _build_room_payload(room_id: str, viewer_player_id: str) -> dict[str, Any]:
    game = get_game(room_id)
    async with AsyncSessionLocal() as session:
        room_res = await session.execute(select(Room).where(Room.id == room_id))
        room = room_res.scalar_one()

        members_res = await session.execute(
            select(RoomMember, Player)
            .join(Player, RoomMember.player_id == Player.id)
            .where(RoomMember.room_id == room_id)
            .order_by(RoomMember.joined_at.asc())
        )
        members = []
        viewer_is_screen = False
        for rm, p in members_res.all():
            if p.id == viewer_player_id:
                viewer_is_screen = bool(rm.is_screen)
            members.append(
                {
                    "id": p.id,
                    "name": p.name,
                    "avatar": p.avatar or "🦊",
                    "is_connected": manager.is_player_online(room_id, p.id),
                    "is_host": p.id == room.host_player_id,
                    "is_screen": bool(rm.is_screen),
                }
            )

        match_payload = None
        if room.active_match_id:
            m_res = await session.execute(select(Match).where(Match.id == room.active_match_id))
            match = m_res.scalar_one_or_none()
            if match:
                raw_state = json.loads(match.state_json)
                match_payload = {
                    "match_id": match.id,
                    "status": match.status,
                    "state": game.get_client_state(raw_state, viewer_player_id),
                }

        host_online = bool(room.host_player_id and manager.is_player_online(room_id, room.host_player_id))

        return {
            "type": "room_state",
            "room": {
                "id": room.id,
                "game": game.metadata(),
                "host_player_id": room.host_player_id,
                "host_online": host_online,
                "members": members,
            },
            "match": match_payload,
            "you": {
                "player_id": viewer_player_id,
                "is_host": viewer_player_id == room.host_player_id,
                "is_screen": viewer_is_screen,
            },
        }


async def _broadcast_room_state(room_id: str) -> None:
    for pid in manager.connected_player_ids(room_id):
        payload = await _build_room_payload(room_id, pid)
        await manager.send_to_player(room_id, pid, payload)


@app.get("/api/rooms/{room_id}")
async def get_room(room_id: str, player_id: str = Query("")) -> dict[str, Any]:
    if room_id not in GAME_REGISTRY:
        raise HTTPException(status_code=404, detail="Sala não encontrada.")
    return await _build_room_payload(room_id, player_id)


@app.websocket("/ws/hub")
async def ws_hub(ws: WebSocket):
    await manager.connect_hub(ws)
    try:
        catalog = await _build_games_catalog()
        await manager.send_json(ws, {"type": "hub_state", "games": catalog})
        while True:
            await ws.receive_text()
    except WebSocketDisconnect:
        manager.disconnect_hub(ws)
    except Exception:
        manager.disconnect_hub(ws)


@app.websocket("/ws/rooms/{room_id}")
async def ws_room(ws: WebSocket, room_id: str, player_id: str = Query(...)):
    if room_id not in GAME_REGISTRY:
        await ws.close(code=4004)
        return

    async with AsyncSessionLocal() as session:
        p_res = await session.execute(select(Player).where(Player.id == player_id))
        player = p_res.scalar_one_or_none()
        if player is None:
            await ws.close(code=4001)
            return
        player.last_seen = utcnow()

        room_res = await session.execute(select(Room).where(Room.id == room_id))
        room = room_res.scalar_one()

        rm_res = await session.execute(
            select(RoomMember).where(RoomMember.room_id == room_id, RoomMember.player_id == player_id)
        )
        rm = rm_res.scalar_one_or_none()
        if rm is None:
            session.add(RoomMember(room_id=room_id, player_id=player_id, is_connected=True))
        else:
            rm.is_connected = True

        # Assign host automatically if room has no host yet
        if not room.host_player_id:
            room.host_player_id = player_id

        # Auto-start utility rooms (Placar & Caixa de Mesa) immediately with zero lobby friction
        if room.game_type in ("placar", "caixa_mesa") and not room.active_match_id:
            util_game = get_game(room.game_type)
            match_id = str(uuid.uuid4())
            initial_state = util_game.create_initial_state([], {})
            session.add(
                Match(
                    id=match_id,
                    room_id=room_id,
                    game_type=room.game_type,
                    status="in_progress",
                    state_json=json.dumps(initial_state, ensure_ascii=False),
                )
            )
            room.active_match_id = match_id
            room.updated_at = utcnow()
            await session.flush()

        # In Placar, automatically ensure everyone currently online (non-screen) appears on the scoreboard
        if room.game_type == "placar" and room.active_match_id:
            m_res = await session.execute(select(Match).where(Match.id == room.active_match_id))
            match_obj = m_res.scalar_one_or_none()
            if match_obj is not None:
                from backend.games.placar import SCOREBOARD_COLORS

                st = json.loads(match_obj.state_json)
                entries = st.setdefault("entries", [])
                existing_norms = {str(e.get("name", "")).strip().lower() for e in entries}

                # Gather all currently online player IDs across rooms + the player joining right now
                online_ids = set()
                for rid_conns in manager.room_connections.values():
                    online_ids.update(rid_conns.keys())
                is_joining_screen = bool(rm.is_screen) if rm is not None else False
                if not is_joining_screen:
                    online_ids.add(player_id)

                # Exclude players currently marked as Screen Mode in this room
                scr_res = await session.execute(
                    select(RoomMember.player_id).where(
                        RoomMember.room_id == room_id, RoomMember.is_screen.is_(True)
                    )
                )
                screen_ids = {r[0] for r in scr_res.all()}
                candidate_ids = [pid for pid in online_ids if pid not in screen_ids]

                if candidate_ids:
                    p_rows = await session.execute(select(Player).where(Player.id.in_(candidate_ids)))
                    changed = False
                    for p_obj in p_rows.scalars().all():
                        norm = p_obj.name.strip().lower()
                        if norm and norm not in existing_norms and len(entries) < 40:
                            existing_norms.add(norm)
                            entries.append(
                                {
                                    "id": str(uuid.uuid4())[:8],
                                    "name": p_obj.name.strip()[:40],
                                    "score": 0,
                                    "color": SCOREBOARD_COLORS[len(entries) % len(SCOREBOARD_COLORS)],
                                }
                            )
                            changed = True
                    if changed:
                        st["seq"] = int(st.get("seq", 0)) + 1
                        match_obj.state_json = json.dumps(st, ensure_ascii=False)
                        match_obj.updated_at = utcnow()

        await session.commit()

    await manager.connect_room(room_id, player_id, ws)
    await _broadcast_room_state(room_id)
    await _broadcast_hub_update()

    try:
        while True:
            raw = await ws.receive_text()
            try:
                msg = json.loads(raw)
            except json.JSONDecodeError:
                await manager.send_json(ws, {"type": "error", "message": "Mensagem JSON inválida."})
                continue

            msg_type = msg.get("type")
            if msg_type == "reaction":
                emoji = str(msg.get("emoji", "")).strip()[:8]
                if emoji:
                    await manager.broadcast_room(
                        room_id,
                        {
                            "type": "reaction",
                            "emoji": emoji,
                            "sender_name": player.name,
                            "sender_avatar": player.avatar or "🦊",
                        },
                    )
                continue
            if msg_type == "soundboard":
                sound_id = str(msg.get("sound_id", "")).strip()[:32]
                if sound_id:
                    await manager.broadcast_room(
                        room_id,
                        {
                            "type": "soundboard",
                            "sound_id": sound_id,
                            "sender_name": player.name,
                            "sender_avatar": player.avatar or "🦊",
                        },
                    )
                continue

            try:
                # Hora de chegada, antes de esperar a vez na fila da sala
                received_at = time.time()
                async with _room_locks[room_id]:
                    await _handle_room_message(room_id, player_id, msg_type, msg, received_at)
            except GameError as exc:
                await manager.send_json(ws, {"type": "error", "message": str(exc)})
            except Exception as exc:
                await manager.send_json(ws, {"type": "error", "message": f"Erro interno: {exc}"})

    except WebSocketDisconnect:
        pass
    finally:
        fully_disconnected = manager.disconnect_room(room_id, player_id, ws)
        if fully_disconnected:
            async with AsyncSessionLocal() as session:
                rm_res = await session.execute(
                    select(RoomMember).where(RoomMember.room_id == room_id, RoomMember.player_id == player_id)
                )
                rm = rm_res.scalar_one_or_none()
                if rm:
                    rm.is_connected = False
                    await session.commit()
            await _broadcast_room_state(room_id)
            await _broadcast_hub_update()


async def _handle_room_message(
    room_id: str, player_id: str, msg_type: str, msg: dict[str, Any], received_at: float
) -> None:
    game = get_game(room_id)

    async with AsyncSessionLocal() as session:
        room_res = await session.execute(select(Room).where(Room.id == room_id))
        room = room_res.scalar_one()
        is_host = room.host_player_id == player_id

        if msg_type == "ping":
            return

        if msg_type == "start_match":
            if not is_host:
                raise GameError("Apenas o Mestre pode iniciar a partida.")

            # Gather everyone currently connected in the room
            members_res = await session.execute(
                select(RoomMember, Player)
                .join(Player, RoomMember.player_id == Player.id)
                .where(RoomMember.room_id == room_id)
                .order_by(RoomMember.joined_at.asc())
            )
            connected_players = [
                {"id": p.id, "name": p.name}
                for rm, p in members_res.all()
                if manager.is_player_online(room_id, p.id) and not rm.is_screen
            ]

            initial_state = game.create_initial_state(connected_players, options=msg.get("options") or {})

            # Mark any previous active match as aborted if still in_progress
            if room.active_match_id:
                old_res = await session.execute(select(Match).where(Match.id == room.active_match_id))
                old_match = old_res.scalar_one_or_none()
                if old_match and old_match.status == "in_progress":
                    old_match.status = "aborted"

            match_id = str(uuid.uuid4())
            match = Match(
                id=match_id,
                room_id=room_id,
                game_type=room.game_type,
                status="in_progress",
                state_json=json.dumps(initial_state, ensure_ascii=False),
            )
            session.add(match)
            session.add(
                MatchEvent(
                    match_id=match_id,
                    player_id=player_id,
                    action_type="start_match",
                    payload_json=json.dumps({"players": connected_players}, ensure_ascii=False),
                )
            )
            room.active_match_id = match_id
            room.updated_at = utcnow()
            await session.commit()

        elif msg_type == "game_action":
            if not room.active_match_id:
                raise GameError("Nenhuma partida ativa nesta sala.")
            m_res = await session.execute(select(Match).where(Match.id == room.active_match_id))
            match = m_res.scalar_one_or_none()
            if match is None:
                raise GameError("Partida não encontrada.")

            action = str(msg.get("action", ""))
            payload = msg.get("payload") or {}
            current_state = json.loads(match.state_json)

            new_state, new_status = game.handle_action(
                state=current_state,
                player_id=player_id,
                is_host=is_host,
                action=action,
                payload={**payload, "received_at": received_at},
            )

            match.state_json = json.dumps(new_state, ensure_ascii=False)
            match.status = new_status
            match.updated_at = utcnow()
            session.add(
                MatchEvent(
                    match_id=match.id,
                    player_id=player_id,
                    action_type=action,
                    payload_json=json.dumps(payload, ensure_ascii=False),
                )
            )
            await session.commit()

        elif msg_type == "end_match":
            if not is_host:
                raise GameError("Apenas o Mestre pode encerrar a partida.")
            if room.active_match_id:
                m_res = await session.execute(select(Match).where(Match.id == room.active_match_id))
                match = m_res.scalar_one_or_none()
                if match and match.status == "in_progress":
                    match.status = "aborted"
                room.active_match_id = None
                room.updated_at = utcnow()
                await session.commit()

        elif msg_type == "kick_player":
            if not is_host:
                raise GameError("Apenas o Mestre pode remover jogadores do lobby.")
            target_id = msg.get("target_player_id")
            if target_id == player_id:
                raise GameError("Você não pode remover a si mesmo.")
            await session.execute(
                delete(RoomMember).where(RoomMember.room_id == room_id, RoomMember.player_id == target_id)
            )
            await session.commit()

        elif msg_type == "transfer_host":
            if not is_host:
                raise GameError("Apenas o Mestre atual pode transferir o cargo.")
            target_id = msg.get("target_player_id")
            rm_res = await session.execute(
                select(RoomMember).where(RoomMember.room_id == room_id, RoomMember.player_id == target_id)
            )
            if rm_res.scalar_one_or_none() is None:
                raise GameError("Jogador alvo não está na sala.")
            room.host_player_id = target_id
            await session.commit()

        elif msg_type == "toggle_screen":
            rm_res = await session.execute(
                select(RoomMember).where(RoomMember.room_id == room_id, RoomMember.player_id == player_id)
            )
            rm = rm_res.scalar_one_or_none()
            if rm is None:
                raise GameError("Você não está na sala.")
            if "is_screen" in msg:
                rm.is_screen = bool(msg["is_screen"])
            else:
                rm.is_screen = not bool(rm.is_screen)
            await session.commit()

        elif msg_type == "claim_host":
            # Allowed if no host or current host is offline
            if room.host_player_id and manager.is_player_online(room_id, room.host_player_id):
                raise GameError("O Mestre atual está online. Peça para ele transferir o cargo.")
            room.host_player_id = player_id
            await session.commit()

        elif msg_type == "leave_room":
            # Only remove from RoomMember if not currently in an active match
            in_active = False
            if room.active_match_id:
                m_res = await session.execute(select(Match).where(Match.id == room.active_match_id))
                m_obj = m_res.scalar_one_or_none()
                if m_obj and m_obj.status == "in_progress":
                    st = json.loads(m_obj.state_json)
                    in_active = any(p["id"] == player_id for p in st.get("players", []))
            if not in_active:
                await session.execute(
                    delete(RoomMember).where(RoomMember.room_id == room_id, RoomMember.player_id == player_id)
                )
                if room.host_player_id == player_id:
                    # Pick next connected member as host
                    next_res = await session.execute(
                        select(RoomMember).where(RoomMember.room_id == room_id).order_by(RoomMember.joined_at.asc())
                    )
                    next_member = next_res.scalars().first()
                    room.host_player_id = next_member.player_id if next_member else None
                await session.commit()
        else:
            raise GameError(f"Tipo de mensagem desconhecido: {msg_type}")

    await _broadcast_room_state(room_id)
    await _broadcast_hub_update()


# Versão dos arquivos do site: muda a cada deploy para o celular não usar JS/CSS antigos do cache.
ASSET_VERSION = (os.getenv("RAILWAY_GIT_COMMIT_SHA") or uuid.uuid4().hex)[:12]


@app.middleware("http")
async def no_stale_cache(request, call_next):
    response = await call_next(request)
    path = request.url.path
    if path == "/" or path.startswith("/static/"):
        response.headers["Cache-Control"] = "no-cache"
    return response


# Mount static frontend files
if FRONTEND_DIR.exists():
    app.mount("/static", StaticFiles(directory=str(FRONTEND_DIR)), name="static")


@app.get("/")
async def serve_index():
    index_path = FRONTEND_DIR / "index.html"
    if not index_path.exists():
        raise HTTPException(status_code=404, detail="Frontend não encontrado.")
    html = index_path.read_text(encoding="utf-8")
    html = re.sub(r'(/static/[^"?]+\.(?:js|css))"', rf'\1?v={ASSET_VERSION}"', html)
    return Response(
        content=html,
        media_type="text/html; charset=utf-8",
        headers={"Cache-Control": "no-store, no-cache, must-revalidate"},
    )
