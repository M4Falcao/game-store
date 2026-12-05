import copy
import random
from typing import Any

from backend.games.base import BaseGame, GameError

SINTONIA_PAIRS: list[tuple[str, str]] = [
    ("Vilão incompreendido", "Puro mal"),
    ("Comida de pobre", "Comida de rico"),
    ("Frio", "Quente"),
    ("Subestimado", "Superestimado"),
    ("Inútil em um apocalipse", "Essencial em um apocalipse"),
    ("Fácil de fazer", "Impossível de fazer"),
    ("Brega", "Estiloso"),
    ("Normal", "Completamente bizarro"),
    ("Inofensivo", "Mortal"),
    ("Entediante", "Viciante"),
    ("Péssimo presente", "Melhor presente"),
    ("Coisa de criança", "Coisa de idoso"),
    ("Barato", "Absurdamente caro"),
    ("Feio", "Obra de arte"),
    ("Fácil de esquecer", "Inesquecível"),
    ("Ruim de cheiro", "Cheiro maravilhoso"),
    ("Lento", "Velocidade da luz"),
    ("Leve", "Pesado demais"),
    ("Fraco", "Invencível"),
    ("Pior superpoder", "Melhor superpoder"),
    ("Filme ruim", "Obra-prima do cinema"),
    ("Desculpa esfarrapada", "Desculpa inquestionável"),
    ("Pessoa calma", "Pessoa caótica"),
    ("Lugar seguro", "Lugar perigoso"),
    ("Comida saudável", "Bomba calórica"),
    ("Coisa pequena", "Gigantesco"),
    ("Saudável", "Tóxico"),
    ("Triste", "Hilário"),
    ("Antiquado", "Futurista"),
    ("Silencioso", "Ensurdecedor"),
    ("Animal fofo", "Animal assustador"),
    ("Péssimo 1º encontro", "1º encontro perfeito"),
    ("Ninguém conhece", "Todo mundo conhece"),
    ("Trabalho tranquilo", "Trabalho estressante"),
    ("Sem graça", "Genial"),
    ("Falso", "100% real"),
    ("Vício leve", "Vício perigoso"),
    ("Hobby nerd", "Hobby mainstream"),
    ("Coisa temporária", "Para sempre"),
    ("Pior sabor de pizza", "Melhor sabor de pizza"),
    ("Fácil de perder", "Impossível de perder"),
    ("Herói fraco", "Herói apelão"),
    ("Música calma", "Música para quebrar tudo"),
    ("Invenção irrelevante", "Mudou a humanidade"),
    ("Macio", "Duro como pedra"),
]


class SintoniaGame(BaseGame):
    game_type = "sintonia"
    title = "SINTONIA"
    subtitle = "ESCALAS SUBJETIVAS // TELEPATIA"
    description = (
        "O Psíquico vê um alvo secreto no semicírculo e dá uma dica entre dois conceitos opostos. "
        "A equipe gira o ponteiro na Tela para acertar o centro (4, 3 ou 2 pontos)!"
    )
    min_players = 2
    max_players = 20
    accent_color = "#fcee0a"

    def _pick_pair(self, used_indices: list[int]) -> tuple[dict[str, str], list[int]]:
        all_idx = list(range(len(SINTONIA_PAIRS)))
        available = [i for i in all_idx if i not in used_indices]
        if not available:
            used_indices = []
            available = all_idx
        chosen = random.choice(available)
        left, right = SINTONIA_PAIRS[chosen]
        return {"left": left, "right": right}, used_indices + [chosen]

    def _setup_game(self, players: list[dict[str, str]], mode: str = "teams") -> dict[str, Any]:
        if len(players) < self.min_players:
            raise GameError(f"Sintonia precisa de pelo menos {self.min_players} jogadores.")

        clean_mode = "coop" if mode == "coop" else "teams"
        shuffled = [{"id": p["id"], "name": p["name"]} for p in players]
        random.shuffle(shuffled)

        if clean_mode == "teams":
            team_a = [p["id"] for i, p in enumerate(shuffled) if i % 2 == 0]
            team_b = [p["id"] for i, p in enumerate(shuffled) if i % 2 == 1]
            teams = {"A": team_a, "B": team_b}
            scores = {"A": 0, "B": 0}
            cursors = {"A": 0, "B": 0}
            active_team = "A"
        else:
            teams = {"coop": [p["id"] for p in shuffled]}
            scores = {"coop": 0}
            cursors = {"coop": 0}
            active_team = "coop"

        pair, used_indices = self._pick_pair([])
        psychic_id = teams[active_team][0]

        return {
            "mode": clean_mode,
            "players": shuffled,
            "teams": teams,
            "team_names": {"A": "Time Ciano", "B": "Time Magenta", "coop": "Equipe Unida"},
            "scores": scores,
            "cursors": cursors,
            "active_team": active_team,
            "psychic_id": psychic_id,
            "round_number": 1,
            "pair": pair,
            "used_pair_indices": used_indices,
            "target": random.randint(10, 90),  # 0..100 semicircle scale
            "dial": 50,
            "phase": "psychic_peek",  # psychic_peek | guessing | revealed
            "last_points": None,
            "history": [],
        }

    def create_initial_state(
        self, players: list[dict[str, str]], options: dict[str, Any] | None = None
    ) -> dict[str, Any]:
        options = options or {}
        return self._setup_game(players, mode=str(options.get("mode", "teams")))

    @staticmethod
    def score_distance(target: int, dial: int) -> int:
        diff = abs(target - dial)
        if diff <= 4:
            return 4
        if diff <= 11:
            return 3
        if diff <= 18:
            return 2
        return 0

    def handle_action(
        self,
        state: dict[str, Any],
        player_id: str,
        is_host: bool,
        action: str,
        payload: dict[str, Any],
    ) -> tuple[dict[str, Any], str]:
        new_state = copy.deepcopy(state)

        if action == "reroll_pair":
            if new_state["phase"] != "psychic_peek":
                raise GameError("Só é possível trocar o par antes de esconder o alvo.")
            if player_id != new_state["psychic_id"] and not is_host:
                raise GameError("Apenas o Psíquico ou o Mestre pode sortear outro par.")
            pair, used = self._pick_pair(new_state.get("used_pair_indices", []))
            new_state["pair"] = pair
            new_state["used_pair_indices"] = used
            return new_state, "in_progress"

        if action == "hide_target":
            if new_state["phase"] != "psychic_peek":
                return new_state, "in_progress"
            new_state["phase"] = "guessing"
            new_state["dial"] = 50
            return new_state, "in_progress"

        if action == "set_dial":
            if new_state["phase"] != "guessing":
                raise GameError("O ponteiro só pode ser movido na fase de palpite.")
            val = payload.get("dial")
            if not isinstance(val, (int, float)):
                raise GameError("Posição do ponteiro inválida.")
            new_state["dial"] = max(0, min(100, int(round(val))))
            return new_state, "in_progress"

        if action == "reveal":
            if new_state["phase"] != "guessing":
                raise GameError("O alvo só pode ser revelado após o palpite.")
            pts = self.score_distance(new_state["target"], new_state["dial"])
            team = new_state["active_team"]
            new_state["scores"][team] = new_state["scores"].get(team, 0) + pts
            new_state["last_points"] = pts
            new_state["phase"] = "revealed"

            player_map = {p["id"]: p["name"] for p in new_state["players"]}
            new_state["history"].append(
                {
                    "round": new_state["round_number"],
                    "team": team,
                    "psychic_name": player_map.get(new_state["psychic_id"], "?"),
                    "pair": dict(new_state["pair"]),
                    "target": new_state["target"],
                    "dial": new_state["dial"],
                    "points": pts,
                }
            )
            return new_state, "in_progress"

        if action == "next_round":
            if new_state["phase"] != "revealed":
                raise GameError("Revele a rodada atual antes de avançar.")

            if new_state["mode"] == "teams":
                next_team = "B" if new_state["active_team"] == "A" else "A"
            else:
                next_team = "coop"

            new_state["active_team"] = next_team
            team_members = new_state["teams"][next_team]
            new_state["cursors"][next_team] = (new_state["cursors"][next_team] + 1) % len(team_members)
            new_state["psychic_id"] = team_members[new_state["cursors"][next_team]]
            new_state["round_number"] += 1

            pair, used = self._pick_pair(new_state.get("used_pair_indices", []))
            new_state["pair"] = pair
            new_state["used_pair_indices"] = used
            new_state["target"] = random.randint(10, 90)
            new_state["dial"] = 50
            new_state["last_points"] = None
            new_state["phase"] = "psychic_peek"
            return new_state, "in_progress"

        if action == "switch_mode":
            if not is_host:
                raise GameError("Apenas o Mestre pode alternar entre 2 Times e Cooperativo.")
            next_mode = "coop" if new_state["mode"] == "teams" else "teams"
            return self._setup_game(new_state["players"], mode=next_mode), "in_progress"

        raise GameError(f"Ação desconhecida no Sintonia: {action}")

    def get_client_state(self, state: dict[str, Any], player_id: str) -> dict[str, Any]:
        is_psychic = player_id == state["psychic_id"]
        my_team = None
        for team_key, member_ids in state["teams"].items():
            if player_id in member_ids:
                my_team = team_key
                break

        can_see_target = state["phase"] == "revealed" or (
            state["phase"] == "psychic_peek" and is_psychic
        )

        player_map = {p["id"]: p["name"] for p in state["players"]}

        return {
            "game_type": self.game_type,
            "mode": state["mode"],
            "players": state["players"],
            "teams": state["teams"],
            "team_names": state["team_names"],
            "scores": state["scores"],
            "active_team": state["active_team"],
            "active_team_name": state["team_names"][state["active_team"]],
            "psychic_id": state["psychic_id"],
            "psychic_name": player_map.get(state["psychic_id"], "---"),
            "my_team": my_team,
            "my_team_name": state["team_names"].get(my_team) if my_team else None,
            "is_psychic": is_psychic,
            "is_my_team_turn": my_team == state["active_team"] if my_team else False,
            "round_number": state["round_number"],
            "pair": state["pair"],
            "target": state["target"] if can_see_target else None,
            "dial": state["dial"],
            "phase": state["phase"],
            "last_points": state["last_points"],
            "history": state["history"][-6:],
        }
