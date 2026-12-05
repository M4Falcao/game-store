import copy
import random
from typing import Any

from backend.games.base import BaseGame, GameError

PLAYER_COLORS: list[str] = [
    "#00f0ff",  # Electric Cyan
    "#ff2e93",  # Neon Magenta
    "#fcee0a",  # Acid Yellow
    "#00ff9d",  # Cyber Green
    "#ff7b00",  # Neon Orange
    "#b967ff",  # Cyber Purple
    "#ff3b63",  # Laser Red
    "#38bdf8",  # Sky Neon
    "#a3e635",  # Lime
    "#f472b6",  # Hot Pink
    "#2dd4bf",  # Teal
    "#fb923c",  # Amber
    "#818cf8",  # Indigo Glow
    "#e879f9",  # Fuchsia
    "#fde047",  # Gold
]

ARTISTA_FALSO_WORDS: list[tuple[str, str]] = [
    ("Animal", "Dinossauro"),
    ("Animal", "Polvo"),
    ("Animal", "Pinguim"),
    ("Animal", "Girafa"),
    ("Animal", "Canguru"),
    ("Animal", "Tubarão"),
    ("Animal", "Flamingo"),
    ("Animal", "Elefante"),
    ("Animal", "Borboleta"),
    ("Animal", "Coruja"),
    ("Comida", "Sushi"),
    ("Comida", "Hambúrguer"),
    ("Comida", "Abacaxi"),
    ("Comida", "Sorvete"),
    ("Comida", "Pizza"),
    ("Comida", "Cachorro-quente"),
    ("Comida", "Melancia"),
    ("Comida", "Bolo de aniversário"),
    ("Comida", "Pipoca"),
    ("Objeto", "Guarda-chuva"),
    ("Objeto", "Bicicleta"),
    ("Objeto", "Telescópio"),
    ("Objeto", "Guitarra"),
    ("Objeto", "Relógio"),
    ("Objeto", "Tesoura"),
    ("Objeto", "Lâmpada"),
    ("Objeto", "Óculos"),
    ("Objeto", "Câmera fotográfica"),
    ("Objeto", "Mochila"),
    ("Lugar", "Castelo"),
    ("Lugar", "Farol"),
    ("Lugar", "Pirâmide"),
    ("Lugar", "Montanha-russa"),
    ("Lugar", "Ilha deserta"),
    ("Lugar", "Vulcão"),
    ("Lugar", "Iglu"),
    ("Veículo", "Foguete"),
    ("Veículo", "Submarino"),
    ("Veículo", "Helicóptero"),
    ("Veículo", "Navio Pirata"),
    ("Veículo", "Balão de ar quente"),
    ("Veículo", "Trem"),
    ("Personagem", "Homem-Aranha"),
    ("Personagem", "Pikachu"),
    ("Personagem", "Darth Vader"),
    ("Personagem", "Shrek"),
    ("Personagem", "Fantasma"),
    ("Personagem", "Robô"),
    ("Natureza", "Arco-íris"),
    ("Natureza", "Cacto"),
]


class ArtistaFalsoGame(BaseGame):
    game_type = "artista_falso"
    title = "O ARTISTA FALSO"
    subtitle = "DESENHO & BLEFE // 1 TRAÇO POR VEZ"
    description = (
        "Todos desenham o mesmo tema secreto no canvas compartilhado (1 único traço por vez, em 2 voltas), "
        "exceto o Artista Falso, que só sabe a categoria geral. No final, votem para descobrir o impostor!"
    )
    min_players = 3
    max_players = 15
    accent_color = "#00ff9d"

    def _deal_round(
        self,
        players: list[dict[str, str]],
        round_number: int = 1,
        used_indices: list[int] | None = None,
    ) -> dict[str, Any]:
        if len(players) < self.min_players:
            raise GameError(f"O Artista Falso precisa de pelo menos {self.min_players} jogadores.")
        if len(players) > self.max_players:
            raise GameError(f"Máximo de {self.max_players} jogadores.")

        used = list(used_indices or [])
        all_idx = list(range(len(ARTISTA_FALSO_WORDS)))
        available = [i for i in all_idx if i not in used]
        if not available:
            used = []
            available = all_idx
        chosen_idx = random.choice(available)
        category, word = ARTISTA_FALSO_WORDS[chosen_idx]

        order = [{"id": p["id"], "name": p["name"]} for p in players]
        random.shuffle(order)
        colors = {
            p["id"]: PLAYER_COLORS[i % len(PLAYER_COLORS)]
            for i, p in enumerate(order)
        }
        fake_artist_id = random.choice([p["id"] for p in order])

        return {
            "round_number": round_number,
            "category": category,
            "word": word,
            "used_word_indices": used + [chosen_idx],
            "players": order,
            "colors": colors,
            "fake_artist_id": fake_artist_id,
            "total_laps": 2,
            "turn_index": 0,  # 0 .. len(players) * total_laps - 1
            "strokes": [],  # list of {player_id, color, lap, points: [[x, y], ...]}
            "phase": "drawing",  # drawing | voting | finished
            "votes": {},  # voter_id -> suspect_id
            "winner": None,  # artists | fake_artist
            "most_voted_ids": [],
        }

    def create_initial_state(
        self, players: list[dict[str, str]], options: dict[str, Any] | None = None
    ) -> dict[str, Any]:
        return self._deal_round(players=players, round_number=1)

    def _current_drawer_id(self, state: dict[str, Any]) -> str | None:
        if state["phase"] != "drawing":
            return None
        n = len(state["players"])
        return state["players"][state["turn_index"] % n]["id"]

    def _finalize_votes(self, state: dict[str, Any]) -> None:
        tally: dict[str, int] = {}
        for suspect_id in state["votes"].values():
            tally[suspect_id] = tally.get(suspect_id, 0) + 1

        max_votes = max(tally.values(), default=0)
        most_voted = [pid for pid, count in tally.items() if count == max_votes and max_votes > 0]
        state["most_voted_ids"] = most_voted

        # Artists win if the Fake Artist is uniquely the most voted suspect
        if len(most_voted) == 1 and most_voted[0] == state["fake_artist_id"]:
            state["winner"] = "artists"
        else:
            state["winner"] = "fake_artist"
        state["phase"] = "finished"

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

        if action == "submit_stroke":
            if new_state["phase"] != "drawing":
                raise GameError("A fase de desenho já terminou.")
            drawer_id = self._current_drawer_id(new_state)
            # Allow the active drawer, host, or a shared Tela (not in valid_ids) to submit the active player's stroke
            if player_id in valid_ids and player_id != drawer_id and not is_host:
                raise GameError("Aguarde a sua vez de desenhar!")

            raw_points = payload.get("points")
            if not isinstance(raw_points, list) or len(raw_points) < 2:
                raise GameError("Faça um traço contínuo no canvas.")

            # Normalize and cap points for smooth rendering & compact DB persistence
            cleaned: list[list[int]] = []
            step = max(1, len(raw_points) // 250)
            for pt in raw_points[::step]:
                if isinstance(pt, (list, tuple)) and len(pt) == 2:
                    x = max(0, min(1000, int(round(float(pt[0])))))
                    y = max(0, min(650, int(round(float(pt[1])))))
                    cleaned.append([x, y])
            # Always include final point
            last_pt = raw_points[-1]
            if isinstance(last_pt, (list, tuple)) and len(last_pt) == 2:
                lx = max(0, min(1000, int(round(float(last_pt[0])))))
                ly = max(0, min(650, int(round(float(last_pt[1])))))
                if not cleaned or cleaned[-1] != [lx, ly]:
                    cleaned.append([lx, ly])

            if len(cleaned) < 2:
                raise GameError("Traço muito curto.")

            n = len(new_state["players"])
            current_lap = (new_state["turn_index"] // n) + 1
            new_state["strokes"].append(
                {
                    "player_id": drawer_id,
                    "color": new_state["colors"][drawer_id],
                    "lap": current_lap,
                    "points": cleaned,
                }
            )
            new_state["turn_index"] += 1

            if new_state["turn_index"] >= n * new_state["total_laps"]:
                new_state["phase"] = "voting"

            return new_state, "in_progress"

        if action == "undo_stroke":
            if not is_host:
                raise GameError("Apenas o Mestre pode desfazer o último traço.")
            if not new_state["strokes"]:
                return new_state, "in_progress"
            new_state["strokes"].pop()
            new_state["turn_index"] = max(0, new_state["turn_index"] - 1)
            new_state["phase"] = "drawing"
            new_state["votes"] = {}
            return new_state, "in_progress"

        if action == "cast_vote":
            if new_state["phase"] != "voting":
                raise GameError("A votação ainda não começou.")
            if player_id not in valid_ids:
                raise GameError("Apenas jogadores da partida podem votar.")
            suspect_id = payload.get("suspect_id")
            if suspect_id not in valid_ids:
                raise GameError("Suspeito inválido.")
            if suspect_id == player_id:
                raise GameError("Você não pode votar em si mesmo.")
            new_state["votes"][player_id] = suspect_id

            if len(new_state["votes"]) == len(new_state["players"]):
                self._finalize_votes(new_state)
                return new_state, "finished"
            return new_state, "in_progress"

        if action == "finish_voting":
            if not is_host:
                raise GameError("Apenas o Mestre pode encerrar a votação.")
            if new_state["phase"] != "voting":
                raise GameError("Não está em fase de votação.")
            self._finalize_votes(new_state)
            return new_state, "finished"

        if action == "new_round":
            if not is_host:
                raise GameError("Apenas o Mestre pode iniciar uma nova rodada.")
            next_state = self._deal_round(
                players=new_state["players"],
                round_number=new_state.get("round_number", 1) + 1,
                used_indices=new_state.get("used_word_indices", []),
            )
            return next_state, "in_progress"

        raise GameError(f"Ação desconhecida em O Artista Falso: {action}")

    def get_client_state(self, state: dict[str, Any], player_id: str) -> dict[str, Any]:
        is_finished = state["phase"] == "finished"
        is_participant = any(p["id"] == player_id for p in state["players"])
        is_fake_artist = player_id == state["fake_artist_id"]
        n = len(state["players"])
        total_turns = n * state["total_laps"]
        current_lap = min(state["total_laps"], (state["turn_index"] // n) + 1)

        # Secret word is visible to true artists during play, and to everyone once finished
        visible_word = None
        if is_finished or (is_participant and not is_fake_artist):
            visible_word = state["word"]

        vote_tally: dict[str, int] = {}
        if is_finished:
            for sid in state["votes"].values():
                vote_tally[sid] = vote_tally.get(sid, 0) + 1

        return {
            "game_type": self.game_type,
            "round_number": state["round_number"],
            "category": state["category"],
            "word": visible_word,
            "is_participant": is_participant,
            "is_fake_artist": is_fake_artist if is_participant else False,
            "my_color": state["colors"].get(player_id),
            "players": state["players"],
            "colors": state["colors"],
            "total_laps": state["total_laps"],
            "current_lap": current_lap,
            "turn_index": state["turn_index"],
            "total_turns": total_turns,
            "current_drawer_id": self._current_drawer_id(state),
            "strokes": state["strokes"],
            "phase": state["phase"],
            "voted_ids": list(state["votes"].keys()),
            "my_vote": state["votes"].get(player_id),
            "votes": state["votes"] if is_finished else None,
            "vote_tally": vote_tally if is_finished else None,
            "fake_artist_id": state["fake_artist_id"] if is_finished else None,
            "most_voted_ids": state["most_voted_ids"] if is_finished else [],
            "winner": state["winner"],
        }
