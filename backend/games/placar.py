from __future__ import annotations

import copy
import uuid
from typing import Any

from backend.games.base import BaseGame, GameError

SCOREBOARD_COLORS = [
    "#ffd23f",
    "#3b82f6",
    "#ff4d8d",
    "#2ceaa3",
    "#a78bfa",
    "#ff9f1c",
    "#ff595e",
    "#06b6d4",
]


class PlacarGame(BaseGame):
    game_type = "placar"
    title = "PLACAR"
    subtitle = "MARCADOR DE PONTOS"
    description = (
        "Contador de pontos compartilhado para qualquer jogo de mesa. "
        "Adicione nomes livremente, some ou subtraia pontos e salve placares para retomar depois."
    )
    min_players = 1
    max_players = 20

    def create_initial_state(
        self,
        players: list[dict[str, str]],
        options: dict[str, Any] | None = None,
    ) -> dict[str, Any]:
        entries: list[dict[str, Any]] = []
        seen: set[str] = set()
        for p in players or []:
            raw_name = str(p.get("name", "")).strip()[:40]
            norm = raw_name.lower()
            if raw_name and norm not in seen:
                seen.add(norm)
                entries.append(
                    {
                        "id": str(uuid.uuid4())[:8],
                        "name": raw_name,
                        "score": 0,
                        "color": self._next_color(entries),
                    }
                )
        return {
            "board_name": "",
            "entries": entries,
            "seq": 0,
            "last_change": None,
        }

    def _next_color(self, entries: list[dict[str, Any]]) -> str:
        return SCOREBOARD_COLORS[len(entries) % len(SCOREBOARD_COLORS)]

    def handle_action(
        self,
        state: dict[str, Any],
        player_id: str,
        is_host: bool,
        action: str,
        payload: dict[str, Any],
    ) -> tuple[dict[str, Any], str]:
        new_state = copy.deepcopy(state)
        entries: list[dict[str, Any]] = new_state.setdefault("entries", [])
        new_state["seq"] = int(new_state.get("seq", 0)) + 1

        if action == "add_entry":
            raw_name = str(payload.get("name", "")).strip()
            if not raw_name:
                raise GameError("Digite um nome para adicionar ao placar.")
            if len(raw_name) > 40:
                raw_name = raw_name[:40].strip()
            if len(entries) >= 40:
                raise GameError("Limite máximo de 40 pessoas no placar.")

            entry = {
                "id": str(uuid.uuid4())[:8],
                "name": raw_name,
                "score": 0,
                "color": self._next_color(entries),
            }
            entries.append(entry)
            new_state["last_change"] = {
                "type": "add",
                "entry_id": entry["id"],
                "delta": 0,
                "seq": new_state["seq"],
            }
            return new_state, "in_progress"

        if action == "remove_entry":
            entry_id = str(payload.get("entry_id", ""))
            before = len(entries)
            new_state["entries"] = [e for e in entries if e["id"] != entry_id]
            if len(new_state["entries"]) == before:
                raise GameError("Pessoa não encontrada no placar.")
            new_state["last_change"] = {
                "type": "remove",
                "entry_id": entry_id,
                "delta": 0,
                "seq": new_state["seq"],
            }
            return new_state, "in_progress"

        if action == "adjust_score":
            entry_id = str(payload.get("entry_id", ""))
            try:
                delta = int(payload.get("delta", 0))
            except (TypeError, ValueError):
                raise GameError("Valor de pontuação inválido.")
            if delta == 0:
                return new_state, "in_progress"
            if abs(delta) > 100000:
                raise GameError("Valor muito grande para uma única jogada.")

            target = next((e for e in entries if e["id"] == entry_id), None)
            if target is None:
                raise GameError("Pessoa não encontrada no placar.")
            target["score"] = int(target.get("score", 0)) + delta
            new_state["last_change"] = {
                "type": "score",
                "entry_id": entry_id,
                "delta": delta,
                "seq": new_state["seq"],
            }
            return new_state, "in_progress"

        if action == "set_score":
            entry_id = str(payload.get("entry_id", ""))
            try:
                score = int(payload.get("score", 0))
            except (TypeError, ValueError):
                raise GameError("Pontuação inválida.")
            target = next((e for e in entries if e["id"] == entry_id), None)
            if target is None:
                raise GameError("Pessoa não encontrada no placar.")
            old = int(target.get("score", 0))
            target["score"] = score
            new_state["last_change"] = {
                "type": "score",
                "entry_id": entry_id,
                "delta": score - old,
                "seq": new_state["seq"],
            }
            return new_state, "in_progress"

        if action == "reset_scores":
            for e in entries:
                e["score"] = 0
            new_state["last_change"] = {
                "type": "reset",
                "entry_id": None,
                "delta": 0,
                "seq": new_state["seq"],
            }
            return new_state, "in_progress"

        if action == "clear_board":
            new_state["entries"] = []
            new_state["board_name"] = ""
            new_state["last_change"] = {
                "type": "clear",
                "entry_id": None,
                "delta": 0,
                "seq": new_state["seq"],
            }
            return new_state, "in_progress"

        if action == "set_board_name":
            name = str(payload.get("name", "")).strip()[:80]
            new_state["board_name"] = name
            new_state["last_change"] = {
                "type": "save",
                "entry_id": None,
                "delta": 0,
                "seq": new_state["seq"],
            }
            return new_state, "in_progress"

        if action == "load_board":
            name = str(payload.get("name", "")).strip()[:80]
            raw_entries = payload.get("entries")
            if not isinstance(raw_entries, list):
                raise GameError("Lista de pontuações inválida.")
            sanitized: list[dict[str, Any]] = []
            for idx, item in enumerate(raw_entries[:40]):
                if not isinstance(item, dict):
                    continue
                ename = str(item.get("name", "")).strip()[:40]
                if not ename:
                    continue
                try:
                    escore = int(item.get("score", 0))
                except (TypeError, ValueError):
                    escore = 0
                sanitized.append(
                    {
                        "id": str(item.get("id") or str(uuid.uuid4())[:8]),
                        "name": ename,
                        "score": escore,
                        "color": str(item.get("color") or SCOREBOARD_COLORS[idx % len(SCOREBOARD_COLORS)]),
                    }
                )
            new_state["board_name"] = name
            new_state["entries"] = sanitized
            new_state["last_change"] = {
                "type": "load",
                "entry_id": None,
                "delta": 0,
                "seq": new_state["seq"],
            }
            return new_state, "in_progress"

        raise GameError(f"Ação desconhecida no Placar: {action}")

    def get_client_state(self, state: dict[str, Any], player_id: str) -> dict[str, Any]:
        return {
            "board_name": state.get("board_name", ""),
            "entries": state.get("entries", []),
            "seq": state.get("seq", 0),
            "last_change": state.get("last_change"),
        }
