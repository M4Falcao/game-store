from __future__ import annotations

import copy
import random
import time
from typing import Any

from backend.games.base import BaseGame, GameError

VALID_DICE = (4, 6, 8, 10, 12, 20, 100)


class CaixaMesaGame(BaseGame):
    game_type = "caixa_mesa"
    title = "CAIXA DE MESA"
    subtitle = "DADOS • MOEDA • SORTEIOS • AMPULHETA"
    description = (
        "Utilitário compartilhado para qualquer jogo físico: role dados d4 a d100, "
        "jogue cara ou coroa, sorteie quem começa, divida times e use a ampulheta sincronizada."
    )
    min_players = 1
    max_players = 20

    def create_initial_state(
        self,
        players: list[dict[str, str]],
        options: dict[str, Any] | None = None,
    ) -> dict[str, Any]:
        return {
            "seq": 0,
            "last_event": None,
            "last_roll": None,
            "roll_history": [],
            "last_coin": None,
            "last_pick": None,
            "last_teams": None,
            "timer_duration": 60,
            "timer_started_at": None,
        }

    def handle_action(
        self,
        state: dict[str, Any],
        player_id: str,
        is_host: bool,
        action: str,
        payload: dict[str, Any],
    ) -> tuple[dict[str, Any], str]:
        new_state = copy.deepcopy(state)
        new_state["seq"] = int(new_state.get("seq", 0)) + 1
        actor_name = str(payload.get("actor_name", "Mesa")).strip()[:32] or "Mesa"

        if action == "roll_dice":
            sides = int(payload.get("sides", 6))
            count = int(payload.get("count", 1))
            if sides not in VALID_DICE:
                raise GameError("Dado inválido.")
            count = max(1, min(6, count))
            rolls = [random.randint(1, sides) for _ in range(count)]
            entry = {
                "seq": new_state["seq"],
                "actor": actor_name,
                "sides": sides,
                "count": count,
                "rolls": rolls,
                "total": sum(rolls),
            }
            new_state["last_roll"] = entry
            hist = list(new_state.get("roll_history", []))
            hist.insert(0, entry)
            new_state["roll_history"] = hist[:8]
            new_state["last_event"] = {"type": "dice", "seq": new_state["seq"], "data": entry}
            return new_state, "in_progress"

        if action == "flip_coin":
            result = random.choice(["CARA", "COROA"])
            entry = {
                "seq": new_state["seq"],
                "actor": actor_name,
                "result": result,
            }
            new_state["last_coin"] = entry
            new_state["last_event"] = {"type": "coin", "seq": new_state["seq"], "data": entry}
            return new_state, "in_progress"

        if action == "pick_first":
            names = [str(n).strip()[:32] for n in (payload.get("names") or []) if str(n).strip()]
            if not names:
                raise GameError("Adicione pelo menos 1 nome para sortear.")
            winner = random.choice(names)
            entry = {
                "seq": new_state["seq"],
                "winner": winner,
                "pool_size": len(names),
            }
            new_state["last_pick"] = entry
            new_state["last_event"] = {"type": "pick", "seq": new_state["seq"], "data": entry}
            return new_state, "in_progress"

        if action == "split_teams":
            names = [str(n).strip()[:32] for n in (payload.get("names") or []) if str(n).strip()]
            num_teams = max(2, min(4, int(payload.get("num_teams", 2))))
            if len(names) < 2:
                raise GameError("Precisa de pelo menos 2 nomes para dividir times.")
            shuffled = list(names)
            random.shuffle(shuffled)
            teams: list[list[str]] = [[] for _ in range(min(num_teams, len(shuffled)))]
            for idx, name in enumerate(shuffled):
                teams[idx % len(teams)].append(name)
            entry = {
                "seq": new_state["seq"],
                "teams": teams,
            }
            new_state["last_teams"] = entry
            new_state["last_event"] = {"type": "teams", "seq": new_state["seq"], "data": entry}
            return new_state, "in_progress"

        if action == "timer_start":
            duration = max(10, min(600, int(payload.get("duration", 60))))
            new_state["timer_duration"] = duration
            new_state["timer_started_at"] = time.time()
            new_state["last_event"] = {"type": "timer_start", "seq": new_state["seq"], "duration": duration}
            return new_state, "in_progress"

        if action == "timer_reset":
            duration = max(10, min(600, int(payload.get("duration", new_state.get("timer_duration", 60)))))
            new_state["timer_duration"] = duration
            new_state["timer_started_at"] = None
            new_state["last_event"] = {"type": "timer_reset", "seq": new_state["seq"]}
            return new_state, "in_progress"

        raise GameError(f"Ação desconhecida na Caixa de Mesa: {action}")

    def get_client_state(self, state: dict[str, Any], player_id: str) -> dict[str, Any]:
        started_at = state.get("timer_started_at")
        duration = int(state.get("timer_duration", 60))
        if started_at is not None:
            elapsed = max(0, int(time.time() - float(started_at)))
            remaining = max(0, duration - elapsed)
            running = remaining > 0
        else:
            remaining = duration
            running = False

        return {
            "seq": state.get("seq", 0),
            "last_event": state.get("last_event"),
            "last_roll": state.get("last_roll"),
            "roll_history": state.get("roll_history", []),
            "last_coin": state.get("last_coin"),
            "last_pick": state.get("last_pick"),
            "last_teams": state.get("last_teams"),
            "timer_duration": duration,
            "timer_remaining": remaining,
            "timer_running": running,
        }
