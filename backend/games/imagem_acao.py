import copy
import random
import time
from typing import Any

from backend.games.base import BaseGame, GameError

IMAGEM_ACAO_CATEGORIES: list[tuple[str, str, list[str]]] = [
    (
        "Ação",
        "🏃",
        [
            "Escovar os dentes",
            "Trocar pneu furado",
            "Fazer churrasco",
            "Pular de paraquedas",
            "Pescar um tubarão",
            "Dirigir no trânsito",
            "Fazer malabarismo",
            "Tirar selfie",
            "Passar roupa",
            "Jogar boliche",
            "Cortar cebola chorando",
            "Tocar bateria",
            "Cozinhar macarrão",
            "Fazer yoga",
            "Andar na corda bamba",
            "Dar banho no cachorro",
            "Surfar uma onda gigante",
            "Subir em uma árvore",
            "Fazer embaixadinha",
            "Montar uma barraca",
        ],
    ),
    (
        "Filme",
        "🎬",
        [
            "Titanic",
            "Matrix",
            "Harry Potter",
            "Jurassic Park",
            "O Rei Leão",
            "Star Wars",
            "Velozes e Furiosos",
            "Tubarão",
            "Rocky Balboa",
            "Shrek",
            "Os Vingadores",
            "Toy Story",
            "Procurando Nemo",
            "O Poderoso Chefão",
            "De Volta para o Futuro",
            "Homem-Aranha",
            "Cidade de Deus",
            "Avatar",
            "Frozen",
            "Ratatouille",
        ],
    ),
    (
        "Livro",
        "📚",
        [
            "O Pequeno Príncipe",
            "Dom Casmurro",
            "O Senhor dos Anéis",
            "Alice no País das Maravilhas",
            "Dom Quixote",
            "Percy Jackson",
            "A Culpa é das Estrelas",
            "1984",
            "O Código Da Vinci",
            "O Alquimista",
            "Drácula",
            "Frankenstein",
            "Sherlock Holmes",
            "Jogos Vorazes",
            "As Crônicas de Nárnia",
            "A Revolução dos Bichos",
            "Vidas Secas",
            "Capitães da Areia",
            "O Cortiço",
            "Moby Dick",
        ],
    ),
    (
        "Objeto",
        "📦",
        [
            "Guarda-chuva",
            "Aspirador de pó",
            "Liquidificador",
            "Escada rolante",
            "Cadeira de balanço",
            "Máquina de lavar",
            "Arco e flecha",
            "Tesoura",
            "Micro-ondas",
            "Skate",
            "Serrote",
            "Binóculo",
            "Violino",
            "Ventilador",
            "Bússola",
            "Chuveiro elétrico",
            "Balança",
            "Telescópio",
            "Pandeiro",
            "Batedeira",
        ],
    ),
    (
        "Livre",
        "🎲",
        [
            "Canguru",
            "Polvo",
            "Pinguim",
            "Bicho-preguiça",
            "Astronauta",
            "Bombeiro",
            "Mágico",
            "Pirata",
            "Ninja",
            "Papai Noel",
            "Zumbi",
            "Amor à primeira vista",
            "Sexta-feira 13",
            "Chutar o balde",
            "Pagar mico",
            "Quebrar o gelo",
            "Frio na barriga",
            "Perder o ônibus",
            "Acordar atrasado",
            "Super Mario",
        ],
    ),
]


class ImagemAcaoGame(BaseGame):
    game_type = "imagem_acao"
    title = "IMAGEM & AÇÃO"
    subtitle = "5 PALAVRAS • MÍMICA COM CRONÔMETRO"
    description = (
        "O mímico recebe uma carta com 5 palavras (Ação, Filme, Livro, Objeto e Livre), "
        "escolhe 1 e faz seu time adivinhar usando apenas gestos antes do tempo acabar!"
    )
    min_players = 2
    max_players = 20
    accent_color = "#00ff9d"

    def _pick_card_options(self, used_words: list[str]) -> tuple[list[dict[str, Any]], list[str]]:
        used_set = set(used_words)
        options: list[dict[str, Any]] = []
        new_used = list(used_words)

        for idx, (cat_name, icon, words) in enumerate(IMAGEM_ACAO_CATEGORIES):
            available = [w for w in words if w not in used_set]
            if not available:
                available = list(words)
                new_used = [w for w in new_used if w not in words]
            word = random.choice(available)
            new_used.append(word)
            used_set.add(word)
            options.append(
                {
                    "index": idx,
                    "category": cat_name,
                    "icon": icon,
                    "word": word,
                }
            )
        return options, new_used

    def create_initial_state(
        self, players: list[dict[str, str]], options: dict[str, Any] | None = None
    ) -> dict[str, Any]:
        if len(players) < self.min_players:
            raise GameError(f"Imagem & Ação precisa de pelo menos {self.min_players} jogadores.")

        options = options or {}
        mode = "individual" if options.get("mode") == "individual" else "teams"
        duration = int(options.get("duration", 60))
        if duration not in (45, 60, 90):
            duration = 60
        target_score = int(options.get("target_score", 10))
        if target_score not in (5, 10, 15, 20):
            target_score = 10

        shuffled = [{"id": p["id"], "name": p["name"]} for p in players]
        random.shuffle(shuffled)

        if mode == "teams":
            team_a = [p["id"] for i, p in enumerate(shuffled) if i % 2 == 0]
            team_b = [p["id"] for i, p in enumerate(shuffled) if i % 2 == 1]
            teams = {"A": team_a, "B": team_b}
            scores = {"A": 0, "B": 0}
            cursors = {"A": 0, "B": 0}
            active_team = "A"
            actor_id = team_a[0]
        else:
            teams = {"all": [p["id"] for p in shuffled]}
            scores = {p["id"]: 0 for p in shuffled}
            cursors = {"all": 0}
            active_team = "all"
            actor_id = shuffled[0]["id"]

        card_options, used_words = self._pick_card_options([])

        return {
            "mode": mode,
            "duration": duration,
            "target_score": target_score,
            "players": shuffled,
            "teams": teams,
            "team_names": {"A": "Time Ciano", "B": "Time Magenta", "all": "Individual"},
            "scores": scores,
            "cursors": cursors,
            "active_team": active_team,
            "actor_id": actor_id,
            "round_number": 1,
            "card_options": card_options,
            "selected_index": 0,
            "card": {"category": card_options[0]["category"], "word": card_options[0]["word"]},
            "used_words": used_words,
            "phase": "ready",  # ready | acting | turn_result | finished
            "timer_started_at": None,
            "last_outcome": None,  # correct | missed
            "winner": None,
            "history": [],
        }

    def _finish_turn(self, state: dict[str, Any], outcome: str) -> str:
        state["last_outcome"] = outcome
        state["timer_started_at"] = None

        player_map = {p["id"]: p["name"] for p in state["players"]}
        actor_id = state["actor_id"]
        score_key = state["active_team"] if state["mode"] == "teams" else actor_id

        if outcome == "correct":
            state["scores"][score_key] = state["scores"].get(score_key, 0) + 1

        state["history"].append(
            {
                "round": state["round_number"],
                "actor_name": player_map.get(actor_id, "?"),
                "team": state["active_team"],
                "category": state["card"]["category"],
                "word": state["card"]["word"],
                "outcome": outcome,
            }
        )

        if state["scores"].get(score_key, 0) >= state["target_score"]:
            state["winner"] = (
                state["team_names"][score_key]
                if state["mode"] == "teams"
                else player_map.get(score_key, "?")
            )
            state["phase"] = "finished"
            return "finished"

        state["phase"] = "turn_result"
        return "in_progress"

    def handle_action(
        self,
        state: dict[str, Any],
        player_id: str,
        is_host: bool,
        action: str,
        payload: dict[str, Any],
    ) -> tuple[dict[str, Any], str]:
        new_state = copy.deepcopy(state)
        is_actor = player_id == new_state["actor_id"]

        if action == "select_option":
            if new_state["phase"] not in ("ready", "acting"):
                raise GameError("Só é possível escolher a palavra antes ou durante a mímica.")
            if not is_actor and not is_host:
                raise GameError("Apenas o mímico pode escolher qual das 5 palavras fazer.")
            idx = int(payload.get("index", 0))
            opts = new_state.get("card_options", [])
            if idx < 0 or idx >= len(opts):
                raise GameError("Opção de palavra inválida.")
            new_state["selected_index"] = idx
            new_state["card"] = {"category": opts[idx]["category"], "word": opts[idx]["word"]}
            return new_state, "in_progress"

        if action == "reroll_card":
            if new_state["phase"] not in ("ready", "acting"):
                raise GameError("Só é possível trocar as palavras durante a preparação ou mímica.")
            if not is_actor and not is_host:
                raise GameError("Apenas o mímico ou o Mestre pode sortear novas palavras.")
            opts, used = self._pick_card_options(new_state.get("used_words", []))
            new_state["card_options"] = opts
            new_state["selected_index"] = 0
            new_state["card"] = {"category": opts[0]["category"], "word": opts[0]["word"]}
            new_state["used_words"] = used
            return new_state, "in_progress"

        if action == "start_timer":
            if new_state["phase"] != "ready":
                return new_state, "in_progress"
            new_state["phase"] = "acting"
            new_state["timer_started_at"] = time.time()
            return new_state, "in_progress"

        if action == "mark_correct":
            if new_state["phase"] != "acting":
                raise GameError("Inicie o tempo antes de marcar acerto.")
            res = self._finish_turn(new_state, "correct")
            return new_state, res

        if action == "mark_missed":
            if new_state["phase"] != "acting":
                raise GameError("A mímica não está em andamento.")
            res = self._finish_turn(new_state, "missed")
            return new_state, res

        if action == "next_turn":
            if new_state["phase"] != "turn_result":
                raise GameError("Finalize a rodada atual primeiro.")

            if new_state["mode"] == "teams":
                next_team = "B" if new_state["active_team"] == "A" else "A"
            else:
                next_team = "all"

            new_state["active_team"] = next_team
            members = new_state["teams"][next_team]
            new_state["cursors"][next_team] = (new_state["cursors"][next_team] + 1) % len(members)
            new_state["actor_id"] = members[new_state["cursors"][next_team]]
            new_state["round_number"] += 1

            opts, used = self._pick_card_options(new_state.get("used_words", []))
            new_state["card_options"] = opts
            new_state["selected_index"] = 0
            new_state["card"] = {"category": opts[0]["category"], "word": opts[0]["word"]}
            new_state["used_words"] = used
            new_state["phase"] = "ready"
            new_state["timer_started_at"] = None
            new_state["last_outcome"] = None
            return new_state, "in_progress"

        raise GameError(f"Ação desconhecida em Imagem & Ação: {action}")

    def get_client_state(self, state: dict[str, Any], player_id: str) -> dict[str, Any]:
        is_actor = player_id == state["actor_id"]
        my_team = None
        for tk, members in state["teams"].items():
            if player_id in members:
                my_team = tk
                break

        can_see_word = is_actor or state["phase"] in ("turn_result", "finished")
        player_map = {p["id"]: p["name"] for p in state["players"]}

        remaining_seconds = state["duration"]
        if state["phase"] == "acting" and state["timer_started_at"] is not None:
            elapsed = time.time() - float(state["timer_started_at"])
            remaining_seconds = max(0, int(round(state["duration"] - elapsed)))

        return {
            "game_type": self.game_type,
            "mode": state["mode"],
            "duration": state["duration"],
            "target_score": state["target_score"],
            "players": state["players"],
            "teams": state["teams"],
            "team_names": state["team_names"],
            "scores": state["scores"],
            "active_team": state["active_team"],
            "active_team_name": state["team_names"][state["active_team"]],
            "actor_id": state["actor_id"],
            "actor_name": player_map.get(state["actor_id"], "---"),
            "my_team": my_team,
            "my_team_name": state["team_names"].get(my_team) if my_team else None,
            "is_actor": is_actor,
            "is_my_team_turn": my_team == state["active_team"] if my_team else False,
            "round_number": state["round_number"],
            "category": state["card"]["category"],
            "word": state["card"]["word"] if can_see_word else None,
            "card_options": state.get("card_options", []) if is_actor else [],
            "selected_index": state.get("selected_index", 0),
            "phase": state["phase"],
            "timer_started_at": state["timer_started_at"],
            "remaining_seconds": remaining_seconds,
            "last_outcome": state["last_outcome"],
            "winner": state["winner"],
            "history": state["history"][-6:],
        }
