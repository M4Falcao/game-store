import copy
import random
from typing import Any

from backend.games.base import BaseGame, GameError

# Official Resistance balancing: player_count -> (num_spies, [mission_sizes])
RESISTANCE_CONFIG: dict[int, tuple[int, list[int]]] = {
    5: (2, [2, 3, 2, 3, 3]),
    6: (2, [2, 3, 4, 3, 4]),
    7: (3, [2, 3, 3, 4, 4]),
    8: (3, [3, 4, 4, 5, 5]),
    9: (3, [3, 4, 4, 5, 5]),
    10: (4, [3, 4, 4, 5, 5]),
}


class ResistanceGame(BaseGame):
    game_type = "resistance"
    title = "THE RESISTANCE"
    subtitle = "DEDUÇÃO SOCIAL // RESISTÊNCIA VS ESPIÕES"
    description = (
        "Agentes da Resistência tentam completar 3 missões enquanto Espiões infiltrados "
        "trabalham nas sombras para sabotar a operação. Confie com cuidado."
    )
    min_players = 5
    max_players = 10
    accent_color = "#ff007f"

    def create_initial_state(
        self, players: list[dict[str, str]], options: dict[str, Any] | None = None
    ) -> dict[str, Any]:
        n = len(players)
        if n < self.min_players or n > self.max_players:
            raise GameError(
                f"The Resistance exige entre {self.min_players} e {self.max_players} jogadores (atual: {n})."
            )

        num_spies, mission_sizes = RESISTANCE_CONFIG[n]
        seating = [{"id": p["id"], "name": p["name"]} for p in players]
        random.shuffle(seating)

        spy_ids = set(random.sample([p["id"] for p in seating], num_spies))
        roles = {p["id"]: ("spy" if p["id"] in spy_ids else "resistance") for p in seating}

        return {
            "players": seating,
            "roles": roles,
            "num_spies": num_spies,
            "mission_sizes": mission_sizes,
            "two_fails_mission_index": 3 if n >= 7 else None,  # 4th mission (0-indexed 3)
            "current_mission": 0,  # 0..4
            "leader_index": 0,
            "rejection_count": 0,  # 0..5
            "phase": "team_select",  # team_select | team_vote | team_vote_result | mission_vote | mission_result | finished
            "proposed_team": [],
            "team_votes": {},
            "last_team_vote": None,
            "next_phase_after_vote": None,
            "mission_votes": {},
            "mission_history": [],
            "scores": {"resistance": 0, "spy": 0},
            "winner": None,
            "win_reason": None,
        }

    def _current_leader_id(self, state: dict[str, Any]) -> str:
        return state["players"][state["leader_index"]]["id"]

    def _required_fails(self, state: dict[str, Any]) -> int:
        if state["two_fails_mission_index"] is not None and state["current_mission"] == state["two_fails_mission_index"]:
            return 2
        return 1

    def handle_action(
        self,
        state: dict[str, Any],
        player_id: str,
        is_host: bool,
        action: str,
        payload: dict[str, Any],
    ) -> tuple[dict[str, Any], str]:
        new_state = copy.deepcopy(state)
        valid_ids = {p["id"] for p in new_state["players"]}
        leader_id = self._current_leader_id(new_state)

        if action == "toggle_team_member":
            if new_state["phase"] != "team_select":
                raise GameError("Não está na fase de escolha de equipe.")
            if player_id != leader_id and not is_host:
                raise GameError("Apenas o Líder da rodada (ou o Mestre) pode montar a equipe.")
            target_id = payload.get("target_player_id")
            if target_id not in valid_ids:
                raise GameError("Jogador inválido.")
            team = new_state["proposed_team"]
            required_size = new_state["mission_sizes"][new_state["current_mission"]]
            if target_id in team:
                team.remove(target_id)
            else:
                if len(team) >= required_size:
                    raise GameError(f"Esta missão permite exatamente {required_size} agentes.")
                team.append(target_id)
            return new_state, "in_progress"

        if action == "submit_team":
            if new_state["phase"] != "team_select":
                raise GameError("Não está na fase de escolha de equipe.")
            if player_id != leader_id and not is_host:
                raise GameError("Apenas o Líder da rodada pode enviar a equipe.")
            required_size = new_state["mission_sizes"][new_state["current_mission"]]
            if len(new_state["proposed_team"]) != required_size:
                raise GameError(f"Selecione exatamente {required_size} agentes para a missão.")
            new_state["team_votes"] = {}
            new_state["phase"] = "team_vote"
            return new_state, "in_progress"

        if action == "cast_team_vote":
            if new_state["phase"] != "team_vote":
                raise GameError("Não está na fase de votação da equipe.")
            if player_id not in valid_ids:
                raise GameError("Apenas participantes da partida podem votar.")
            vote = payload.get("vote")
            if vote not in ("approve", "reject"):
                raise GameError("Voto inválido. Use 'approve' ou 'reject'.")
            new_state["team_votes"][player_id] = vote

            # Check if everyone has voted
            if len(new_state["team_votes"]) == len(new_state["players"]):
                approvals = sum(1 for v in new_state["team_votes"].values() if v == "approve")
                rejections = sum(1 for v in new_state["team_votes"].values() if v == "reject")
                approved = approvals > rejections

                new_state["last_team_vote"] = {
                    "mission_number": new_state["current_mission"] + 1,
                    "leader_id": leader_id,
                    "team": list(new_state["proposed_team"]),
                    "votes": dict(new_state["team_votes"]),
                    "approvals": approvals,
                    "rejections": rejections,
                    "approved": approved,
                }

                if approved:
                    new_state["rejection_count"] = 0
                    new_state["mission_votes"] = {}
                    new_state["next_phase_after_vote"] = "mission_vote"
                    new_state["phase"] = "team_vote_result"
                else:
                    new_state["rejection_count"] += 1
                    if new_state["rejection_count"] >= 5:
                        new_state["phase"] = "finished"
                        new_state["winner"] = "spy"
                        new_state["win_reason"] = "5 equipes foram rejeitadas consecutivamente. Os Espiões sabotaram o comando!"
                        return new_state, "finished"
                    new_state["next_phase_after_vote"] = "team_select"
                    new_state["phase"] = "team_vote_result"

            return new_state, "in_progress"

        if action == "continue_after_team_vote":
            if new_state["phase"] != "team_vote_result":
                raise GameError("Ação indisponível nesta fase.")
            if player_id != leader_id and not is_host:
                raise GameError("Apenas o Líder ou o Mestre pode avançar.")
            next_phase = new_state["next_phase_after_vote"]
            if next_phase == "team_select":
                new_state["leader_index"] = (new_state["leader_index"] + 1) % len(new_state["players"])
                new_state["proposed_team"] = []
                new_state["team_votes"] = {}
                new_state["phase"] = "team_select"
            else:
                new_state["mission_votes"] = {}
                new_state["phase"] = "mission_vote"
            return new_state, "in_progress"

        if action == "cast_mission_vote":
            if new_state["phase"] != "mission_vote":
                raise GameError("Não está na fase de execução da missão.")
            if player_id not in new_state["proposed_team"]:
                raise GameError("Você não foi escalado para esta missão.")
            vote = payload.get("vote")
            if vote not in ("success", "fail"):
                raise GameError("Jogada inválida. Use 'success' ou 'fail'.")
            if new_state["roles"][player_id] == "resistance" and vote == "fail":
                raise GameError("Agentes da Resistência só podem jogar Sucesso.")

            new_state["mission_votes"][player_id] = vote

            if len(new_state["mission_votes"]) == len(new_state["proposed_team"]):
                successes = sum(1 for v in new_state["mission_votes"].values() if v == "success")
                fails = sum(1 for v in new_state["mission_votes"].values() if v == "fail")
                req_fails = self._required_fails(new_state)
                outcome = "spy" if fails >= req_fails else "resistance"

                new_state["mission_history"].append(
                    {
                        "mission_number": new_state["current_mission"] + 1,
                        "leader_id": leader_id,
                        "team": list(new_state["proposed_team"]),
                        "successes": successes,
                        "fails": fails,
                        "required_fails": req_fails,
                        "outcome": outcome,
                    }
                )
                new_state["scores"][outcome] += 1

                if new_state["scores"]["resistance"] >= 3:
                    new_state["phase"] = "finished"
                    new_state["winner"] = "resistance"
                    new_state["win_reason"] = "A Resistência completou 3 missões com sucesso!"
                    return new_state, "finished"
                if new_state["scores"]["spy"] >= 3:
                    new_state["phase"] = "finished"
                    new_state["winner"] = "spy"
                    new_state["win_reason"] = "Os Espiões sabotaram 3 missões e dominaram a rede!"
                    return new_state, "finished"

                new_state["phase"] = "mission_result"

            return new_state, "in_progress"

        if action == "next_mission":
            if new_state["phase"] != "mission_result":
                raise GameError("Ação indisponível nesta fase.")
            if player_id != leader_id and not is_host:
                raise GameError("Apenas o Líder ou o Mestre pode iniciar a próxima missão.")
            new_state["current_mission"] += 1
            new_state["leader_index"] = (new_state["leader_index"] + 1) % len(new_state["players"])
            new_state["proposed_team"] = []
            new_state["team_votes"] = {}
            new_state["mission_votes"] = {}
            new_state["phase"] = "team_select"
            return new_state, "in_progress"

        raise GameError(f"Ação desconhecida em The Resistance: {action}")

    def get_client_state(self, state: dict[str, Any], player_id: str) -> dict[str, Any]:
        my_role = state["roles"].get(player_id)
        is_finished = state["phase"] == "finished"

        # Spies know fellow spies; at game over everyone sees all roles
        known_spies: list[str] = []
        if my_role == "spy" or is_finished:
            known_spies = [pid for pid, role in state["roles"].items() if role == "spy"]

        return {
            "game_type": self.game_type,
            "players": state["players"],
            "my_role": my_role,
            "known_spies": known_spies,
            "all_roles": state["roles"] if is_finished else None,
            "num_spies": state["num_spies"],
            "mission_sizes": state["mission_sizes"],
            "two_fails_mission_index": state["two_fails_mission_index"],
            "current_mission": state["current_mission"],
            "current_mission_size": state["mission_sizes"][state["current_mission"]],
            "required_fails": self._required_fails(state),
            "leader_index": state["leader_index"],
            "leader_id": self._current_leader_id(state),
            "rejection_count": state["rejection_count"],
            "phase": state["phase"],
            "proposed_team": state["proposed_team"],
            "team_voted_ids": list(state["team_votes"].keys()),
            "my_team_vote": state["team_votes"].get(player_id),
            "last_team_vote": state["last_team_vote"],
            "next_phase_after_vote": state["next_phase_after_vote"],
            "mission_voted_ids": list(state["mission_votes"].keys()),
            "my_mission_vote": state["mission_votes"].get(player_id),
            "mission_history": state["mission_history"],
            "scores": state["scores"],
            "winner": state["winner"],
            "win_reason": state["win_reason"],
        }
