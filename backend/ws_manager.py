import json
from collections import defaultdict
from typing import Any
from fastapi import WebSocket


class ConnectionManager:
    def __init__(self) -> None:
        # room_id -> player_id -> set of WebSocket
        self.room_connections: dict[str, dict[str, set[WebSocket]]] = defaultdict(lambda: defaultdict(set))
        self.hub_connections: set[WebSocket] = set()

    async def connect_hub(self, ws: WebSocket) -> None:
        await ws.accept()
        self.hub_connections.add(ws)

    def disconnect_hub(self, ws: WebSocket) -> None:
        self.hub_connections.discard(ws)

    async def broadcast_hub(self, payload: dict[str, Any]) -> None:
        if not self.hub_connections:
            return
        text = json.dumps(payload, ensure_ascii=False)
        dead: list[WebSocket] = []
        for ws in list(self.hub_connections):
            try:
                await ws.send_text(text)
            except Exception:
                dead.append(ws)
        for ws in dead:
            self.hub_connections.discard(ws)

    async def connect_room(self, room_id: str, player_id: str, ws: WebSocket) -> None:
        await ws.accept()
        self.room_connections[room_id][player_id].add(ws)

    def disconnect_room(self, room_id: str, player_id: str, ws: WebSocket) -> bool:
        """Disconnects socket and returns True if player has NO remaining active sockets in this room."""
        sockets = self.room_connections.get(room_id, {}).get(player_id)
        if sockets is not None:
            sockets.discard(ws)
            if not sockets:
                del self.room_connections[room_id][player_id]
                return True
        return False

    def is_player_online(self, room_id: str, player_id: str) -> bool:
        return bool(self.room_connections.get(room_id, {}).get(player_id))

    async def send_json(self, ws: WebSocket, payload: dict[str, Any]) -> None:
        try:
            await ws.send_text(json.dumps(payload, ensure_ascii=False))
        except Exception:
            pass

    async def send_to_player(self, room_id: str, player_id: str, payload: dict[str, Any]) -> None:
        sockets = list(self.room_connections.get(room_id, {}).get(player_id, set()))
        if not sockets:
            return
        text = json.dumps(payload, ensure_ascii=False)
        dead: list[WebSocket] = []
        for ws in sockets:
            try:
                await ws.send_text(text)
            except Exception:
                dead.append(ws)
        for ws in dead:
            self.disconnect_room(room_id, player_id, ws)

    async def broadcast_room(self, room_id: str, payload: dict[str, Any]) -> None:
        for pid in self.connected_player_ids(room_id):
            await self.send_to_player(room_id, pid, payload)

    def connected_player_ids(self, room_id: str) -> list[str]:
        return list(self.room_connections.get(room_id, {}).keys())


manager = ConnectionManager()
