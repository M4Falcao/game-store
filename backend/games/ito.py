import copy
import random
from typing import Any

from backend.games.base import BaseGame, GameError

ITO_THEMES: list[str] = [
    "Coisas que você encontraria em uma ilha deserta (1 = inútil, 100 = salva sua vida)",
    "Nível de perigo de animais (1 = inofensivo, 100 = mortal)",
    "Melhores comidas do mundo (1 = intragável, 100 = perfeição)",
    "Coisas que dão medo à noite (1 = tranquilo, 100 = pavor absoluto)",
    "Superpoderes (1 = inútil, 100 = nível deus)",
    "Presentes de aniversário (1 = péssimo, 100 = o melhor possível)",
    "Coisas que você faria com 1 milhão de reais (1 = sem graça, 100 = épico)",
    "Lugares para um primeiro encontro (1 = desastre, 100 = inesquecível)",
    "Objetos para sobreviver a um apocalipse zumbi (1 = inútil, 100 = essencial)",
    "Coisas irritantes no dia a dia (1 = leve, 100 = enlouquecedor)",
    "Personagens da cultura pop em uma luta (1 = perde fácil, 100 = invencível)",
    "Sabores de pizza (1 = crime culinário, 100 = obra-prima)",
    "Profissões mais estressantes (1 = paz total, 100 = caos absoluto)",
    "Coisas pesadas (1 = pena, 100 = planeta)",
    "Coisas quentes (1 = morno, 100 = superfície do sol)",
    "Desculpas para chegar atrasado (1 = ninguém acredita, 100 = inquestionável)",
    "Coisas que você levaria para Marte (1 = peso morto, 100 = indispensável)",
    "Jogos ou brincadeiras (1 = entediante, 100 = viciante)",
    "Músicas para tocar em uma festa (1 = esvazia a pista, 100 = hino absoluto)",
    "Coisas caras (1 = troco de pão, 100 = fortuna)",
    "Vilões mais perigosos (1 = piada, 100 = ameaça universal)",
    "Coisas que dão sorte ou alegria instantânea (1 = ok, 100 = euforia)",
    "Esportes mais difíceis (1 = fácil, 100 = sobre-humano)",
    "Coisas que você não quer ouvir no dentista (1 = de boa, 100 = pânico)",
    "Invenções da humanidade (1 = irrelevante, 100 = mudou a história)",
    "Filmes ou séries (1 = dormi no meio, 100 = obra-prima)",
    "Cheiros (1 = insuportável, 100 = maravilhoso)",
    "Coisas rápidas (1 = lesma, 100 = velocidade da luz)",
    "Habilidades úteis no fim do mundo (1 = inútil, 100 = líder da tribo)",
    "Coisas que você encontra no fundo da mochila (1 = normal, 100 = bizarro)",
]


class ItoGame(BaseGame):
    game_type = "ito"
    title = "ITO"
    subtitle = "SINTONIA COOPERATIVA // 1–100"
    description = (
        "Cada jogador recebe um número secreto de 1 a 100. De acordo com o tema da rodada, "
        "dê pistas sem revelar o número, monte a fila do menor para o maior e descubra se o grupo acertou!"
    )
    min_players = 2
    max_players = 20
    accent_color = "#00f0ff"

    def _deal_round(
        self,
        players: list[dict[str, str]],
        theme: str | None = None,
        round_number: int = 1,
    ) -> dict[str, Any]:
        if len(players) < self.min_players:
            raise GameError(f"Ito precisa de pelo menos {self.min_players} jogadores.")
        if len(players) > 100:
            raise GameError("Máximo de 100 jogadores para números únicos de 1 a 100.")

        chosen_numbers = random.sample(range(1, 101), len(players))
        numbers = {p["id"]: num for p, num in zip(players, chosen_numbers)}
        chosen_theme = (theme or "").strip() or random.choice(ITO_THEMES)

        return {
            "round_number": round_number,
            "theme": chosen_theme,
            "players": [{"id": p["id"], "name": p["name"]} for p in players],
            "numbers": numbers,
            # Starts empty as requested: players add & reorder freely
            "ordered_ids": [],
            "unplaced_ids": [p["id"] for p in players],
            "clues": {},
            "phase": "ordering",  # ordering | revealing | finished
            "revealed_count": 0,
            "result": None,  # None | victory | defeat
            "error_indices": [],
        }

    def create_initial_state(
        self, players: list[dict[str, str]], options: dict[str, Any] | None = None
    ) -> dict[str, Any]:
        options = options or {}
        return self._deal_round(players=players, theme=options.get("theme"), round_number=1)

    def _compute_errors(self, ordered_ids: list[str], numbers: dict[str, int], count: int) -> list[int]:
        errors: list[int] = []
        limit = min(count, len(ordered_ids))
        for i in range(1, limit):
            if numbers[ordered_ids[i]] < numbers[ordered_ids[i - 1]]:
                errors.append(i)
        return errors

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

        if action == "add_to_queue":
            if new_state["phase"] != "ordering":
                raise GameError("A fila só pode ser alterada antes da revelação.")
            target_id = payload.get("target_player_id")
            if target_id not in valid_ids:
                raise GameError("Jogador inválido.")
            if target_id in new_state["ordered_ids"]:
                return new_state, "in_progress"
            new_state["unplaced_ids"] = [pid for pid in new_state["unplaced_ids"] if pid != target_id]
            index = payload.get("index")
            if isinstance(index, int) and 0 <= index <= len(new_state["ordered_ids"]):
                new_state["ordered_ids"].insert(index, target_id)
            else:
                new_state["ordered_ids"].append(target_id)
            return new_state, "in_progress"

        if action == "remove_from_queue":
            if new_state["phase"] != "ordering":
                raise GameError("A fila só pode ser alterada antes da revelação.")
            target_id = payload.get("target_player_id")
            if target_id not in valid_ids:
                raise GameError("Jogador inválido.")
            if target_id in new_state["ordered_ids"]:
                new_state["ordered_ids"] = [pid for pid in new_state["ordered_ids"] if pid != target_id]
                if target_id not in new_state["unplaced_ids"]:
                    new_state["unplaced_ids"].append(target_id)
            return new_state, "in_progress"

        if action == "move_in_queue":
            if new_state["phase"] != "ordering":
                raise GameError("A fila só pode ser reordenada antes da revelação.")
            target_id = payload.get("target_player_id")
            new_index = payload.get("new_index")
            if target_id not in new_state["ordered_ids"]:
                raise GameError("Jogador não está na fila.")
            if not isinstance(new_index, int):
                raise GameError("Índice inválido.")
            ordered = new_state["ordered_ids"]
            ordered.remove(target_id)
            clamped = max(0, min(new_index, len(ordered)))
            ordered.insert(clamped, target_id)
            return new_state, "in_progress"

        if action == "set_queue":
            if new_state["phase"] != "ordering":
                raise GameError("A fila só pode ser alterada antes da revelação.")
            incoming = payload.get("ordered_ids", [])
            if not isinstance(incoming, list):
                raise GameError("Lista de ordem inválida.")
            seen: set[str] = set()
            cleaned: list[str] = []
            for pid in incoming:
                if pid in valid_ids and pid not in seen:
                    seen.add(pid)
                    cleaned.append(pid)
            new_state["ordered_ids"] = cleaned
            new_state["unplaced_ids"] = [p["id"] for p in new_state["players"] if p["id"] not in seen]
            return new_state, "in_progress"

        if action == "clear_queue":
            if new_state["phase"] != "ordering":
                raise GameError("A fila só pode ser limpa antes da revelação.")
            new_state["ordered_ids"] = []
            new_state["unplaced_ids"] = [p["id"] for p in new_state["players"]]
            return new_state, "in_progress"

        if action == "set_clue":
            target_id = payload.get("target_player_id") or player_id
            if target_id not in valid_ids:
                raise GameError("Jogador inválido.")
            clue = str(payload.get("clue", "")).strip()[:120]
            if clue:
                new_state["clues"][target_id] = clue
            else:
                new_state["clues"].pop(target_id, None)
            return new_state, "in_progress"

        if action == "change_theme":
            if not is_host:
                raise GameError("Apenas o Mestre pode sortear um novo tema.")
            if new_state["phase"] != "ordering":
                raise GameError("Só é possível sortear outro tema antes da revelação.")
            candidates = [t for t in ITO_THEMES if t != new_state["theme"]]
            new_state["theme"] = random.choice(candidates or ITO_THEMES)
            return new_state, "in_progress"

        if action == "reveal_next":
            if not is_host:
                raise GameError("Apenas o Mestre pode revelar os números.")
            if not new_state["ordered_ids"]:
                raise GameError("Adicione pelo menos um jogador na fila antes de revelar.")
            if new_state["phase"] == "finished":
                return new_state, "finished"
            new_state["phase"] = "revealing"
            new_state["revealed_count"] = min(
                len(new_state["ordered_ids"]),
                new_state["revealed_count"] + 1,
            )
            new_state["error_indices"] = self._compute_errors(
                new_state["ordered_ids"], new_state["numbers"], new_state["revealed_count"]
            )
            if new_state["revealed_count"] >= len(new_state["ordered_ids"]):
                new_state["phase"] = "finished"
                all_placed = len(new_state["unplaced_ids"]) == 0
                new_state["result"] = "victory" if (len(new_state["error_indices"]) == 0 and all_placed) else "defeat"
                return new_state, "finished"
            return new_state, "in_progress"

        if action == "reveal_all":
            if not is_host:
                raise GameError("Apenas o Mestre pode revelar os números.")
            if not new_state["ordered_ids"]:
                raise GameError("Adicione pelo menos um jogador na fila antes de revelar.")
            new_state["revealed_count"] = len(new_state["ordered_ids"])
            new_state["error_indices"] = self._compute_errors(
                new_state["ordered_ids"], new_state["numbers"], new_state["revealed_count"]
            )
            new_state["phase"] = "finished"
            all_placed = len(new_state["unplaced_ids"]) == 0
            new_state["result"] = "victory" if (len(new_state["error_indices"]) == 0 and all_placed) else "defeat"
            return new_state, "finished"

        if action == "new_round":
            if not is_host:
                raise GameError("Apenas o Mestre pode iniciar uma nova rodada.")
            next_state = self._deal_round(
                players=new_state["players"],
                theme=payload.get("theme"),
                round_number=new_state.get("round_number", 1) + 1,
            )
            return next_state, "in_progress"

        raise GameError(f"Ação desconhecida no Ito: {action}")

    def get_client_state(self, state: dict[str, Any], player_id: str) -> dict[str, Any]:
        revealed_ids = set(state["ordered_ids"][: state["revealed_count"]])
        revealed_numbers: dict[str, int] = {}
        for pid in state["ordered_ids"]:
            if pid in revealed_ids or state["phase"] == "finished":
                revealed_numbers[pid] = state["numbers"][pid]
        if state["phase"] == "finished":
            for pid in state["unplaced_ids"]:
                revealed_numbers[pid] = state["numbers"][pid]

        return {
            "game_type": self.game_type,
            "round_number": state["round_number"],
            "theme": state["theme"],
            "players": state["players"],
            "ordered_ids": state["ordered_ids"],
            "unplaced_ids": state["unplaced_ids"],
            "phase": state["phase"],
            "revealed_count": state["revealed_count"],
            "revealed_numbers": revealed_numbers,
            "my_number": state["numbers"].get(player_id),
            "result": state["result"],
            "error_indices": state["error_indices"],
        }
