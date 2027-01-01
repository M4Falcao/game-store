import copy
import random
from typing import Any

from backend.games.base import BaseGame, GameError

BASE_COLORS = ["red", "yellow", "green", "blue", "white"]
RAINBOW_COLOR = "purple"

COLOR_LABELS = {
    "red": "Vermelho",
    "yellow": "Amarelo",
    "green": "Verde",
    "blue": "Azul",
    "white": "Branco",
    "purple": "Roxo",
}

NUMBER_COUNTS = {1: 3, 2: 2, 3: 2, 4: 2, 5: 1}
MAX_CLUES = 8
MAX_FUSES = 3


def _make_deck(colors: list[str]) -> list[dict[str, Any]]:
    deck: list[dict[str, Any]] = []
    card_id = 1
    for color in colors:
        for num, count in NUMBER_COUNTS.items():
            for _ in range(count):
                deck.append(
                    {
                        "id": card_id,
                        "color": color,
                        "number": num,
                        "known_color": None,
                        "known_number": None,
                    }
                )
                card_id += 1
    random.shuffle(deck)
    return deck


def _score_rating(score: int, max_score: int, exploded: bool) -> str:
    if exploded:
        return "💥 Os fogos explodiram antes do show!"
    ratio = score / max(1, max_score)
    if score == max_score:
        return "🎆 LENDÁRIO! Show perfeito nos céus!"
    if ratio >= 0.84:
        return "✨ Espetacular! A plateia foi à loucura!"
    if ratio >= 0.68:
        return "👏 Muito bom! Belos fogos de artifício!"
    if ratio >= 0.48:
        return "🙂 Honroso! Alguns brilhos no céu."
    return "😅 Tímido... mas ninguém se machucou!"


class HanabiGame(BaseGame):
    game_type = "hanabi"
    title = "HANABI"
    subtitle = "COOPERATIVO // FOGOS & MEMÓRIA"
    description = (
        "Você vê as cartas de todo mundo, menos as suas! Dê dicas de cor ou número "
        "para montar sequências de 1 a 5 de cada cor antes de estourar 3 erros."
    )
    min_players = 2
    max_players = 5
    accent_color = "#6d28d9"

    def _hand_size(self, num_players: int) -> int:
        return 5 if num_players <= 3 else 4

    def _deal_state(self, order: list[dict[str, str]], rainbow: bool, round_number: int) -> dict[str, Any]:
        colors = list(BASE_COLORS)
        if rainbow:
            colors.append(RAINBOW_COLOR)
        deck = _make_deck(colors)
        hand_size = self._hand_size(len(order))

        hands: dict[str, list[dict[str, Any]]] = {}
        for p in order:
            hands[p["id"]] = [deck.pop() for _ in range(hand_size)]

        stacks = {c: 0 for c in colors}

        return {
            "players": order,
            "colors": colors,
            "rainbow": rainbow,
            "round_number": round_number,
            "deck": deck,
            "hands": hands,
            "stacks": stacks,
            "discard": [],
            "clues": MAX_CLUES,
            "max_clues": MAX_CLUES,
            "fuses": MAX_FUSES,
            "max_fuses": MAX_FUSES,
            "turn_index": 0,
            "final_turns_remaining": None,
            "phase": "playing",  # playing | finished
            "result": None,  # perfect | completed | exploded
            "last_action": {
                "kind": "start",
                "actor_id": order[0]["id"],
                "text": "Partida iniciada! Monte os fogos de 1 a 5 em cada cor.",
                "touched_indices": [],
                "target_id": None,
            },
            "log": ["Partida iniciada!"],
        }

    def create_initial_state(
        self, players: list[dict[str, str]], options: dict[str, Any] | None = None
    ) -> dict[str, Any]:
        if len(players) < self.min_players:
            raise GameError(f"Hanabi precisa de pelo menos {self.min_players} jogadores.")
        if len(players) > self.max_players:
            raise GameError(f"Hanabi suporta no máximo {self.max_players} jogadores.")

        options = options or {}
        rainbow = bool(options.get("rainbow", False))

        order = [{"id": p["id"], "name": p["name"]} for p in players]
        random.shuffle(order)
        return self._deal_state(order, rainbow=rainbow, round_number=1)

    def _player_name(self, state: dict[str, Any], pid: str) -> str:
        for p in state["players"]:
            if p["id"] == pid:
                return p["name"]
        return "?"

    def _current_player_id(self, state: dict[str, Any]) -> str:
        return state["players"][state["turn_index"]]["id"]

    def _fireworks_sum(self, state: dict[str, Any]) -> int:
        return sum(state["stacks"].values())

    def _max_score(self, state: dict[str, Any]) -> int:
        return len(state["colors"]) * 5

    def _append_log(self, state: dict[str, Any], text: str) -> None:
        state["log"].insert(0, text)
        state["log"] = state["log"][:12]

    def _draw_if_available(self, state: dict[str, Any], player_id: str) -> bool:
        """Draw a card into player's hand if deck is non-empty. Returns True if deck just became empty."""
        if not state["deck"]:
            return False
        state["hands"][player_id].append(state["deck"].pop())
        return len(state["deck"]) == 0

    def _advance_turn_or_finish(self, state: dict[str, Any], deck_just_emptied: bool) -> str:
        # Check perfect victory
        if self._fireworks_sum(state) >= self._max_score(state):
            state["phase"] = "finished"
            state["result"] = "perfect"
            self._append_log(state, "🎆 Todos os fogos completados! Vitória perfeita!")
            return "finished"

        # Check explosion
        if state["fuses"] <= 0:
            state["phase"] = "finished"
            state["result"] = "exploded"
            self._append_log(state, "💥 3º erro! Os fogos explodiram!")
            return "finished"

        # Handle final round countdown when deck hits 0
        if state["final_turns_remaining"] is not None:
            state["final_turns_remaining"] -= 1
            if state["final_turns_remaining"] <= 0:
                state["phase"] = "finished"
                state["result"] = "completed"
                score = self._fireworks_sum(state)
                self._append_log(state, f"🎇 Fim de jogo! Pontuação final: {score}/{self._max_score(state)}.")
                return "finished"
        elif deck_just_emptied:
            state["final_turns_remaining"] = len(state["players"])
            self._append_log(state, "⏳ Última carta comprada! Cada jogador tem mais 1 turno.")

        state["turn_index"] = (state["turn_index"] + 1) % len(state["players"])
        return "in_progress"

    def handle_action(
        self,
        state: dict[str, Any],
        player_id: str,
        is_host: bool,
        action: str,
        payload: dict[str, Any],
    ) -> tuple[dict[str, Any], str]:
        st = copy.deepcopy(state)
        player_ids = [p["id"] for p in st["players"]]

        if action == "new_round":
            if not is_host:
                raise GameError("Apenas o Mestre pode iniciar uma nova partida.")
            new_order = list(st["players"])
            random.shuffle(new_order)
            return self._deal_state(new_order, rainbow=st["rainbow"], round_number=st["round_number"] + 1), "in_progress"

        if st["phase"] != "playing":
            raise GameError("A partida já terminou.")

        if player_id not in player_ids:
            raise GameError("Você não faz parte desta partida.")

        if player_id != self._current_player_id(st):
            raise GameError("Aguarde a sua vez de jogar.")

        actor_name = self._player_name(st, player_id)

        if action == "play_card":
            idx = payload.get("card_index")
            hand = st["hands"][player_id]
            if not isinstance(idx, int) or idx < 0 or idx >= len(hand):
                raise GameError("Carta inválida.")

            card = hand.pop(idx)
            color = card["color"]
            num = card["number"]
            expected = st["stacks"][color] + 1
            color_pt = COLOR_LABELS[color]

            if num == expected:
                st["stacks"][color] = num
                recovered = ""
                if num == 5 and st["clues"] < st["max_clues"]:
                    st["clues"] += 1
                    recovered = " (+1 dica!)"
                msg = f"✅ {actor_name} jogou {color_pt} {num}!{recovered}"
                st["last_action"] = {
                    "kind": "play_ok",
                    "actor_id": player_id,
                    "card": {"color": color, "number": num},
                    "text": msg,
                    "touched_indices": [],
                    "target_id": None,
                }
            else:
                st["discard"].append({"color": color, "number": num})
                st["fuses"] -= 1
                msg = f"💥 {actor_name} tentou jogar {color_pt} {num} (esperado {expected})! Restam {max(0, st['fuses'])} fusíveis."
                st["last_action"] = {
                    "kind": "play_fail",
                    "actor_id": player_id,
                    "card": {"color": color, "number": num},
                    "text": msg,
                    "touched_indices": [],
                    "target_id": None,
                }

            self._append_log(st, msg)
            deck_emptied = self._draw_if_available(st, player_id)
            status = self._advance_turn_or_finish(st, deck_emptied)
            return st, status

        if action == "discard_card":
            if st["clues"] >= st["max_clues"]:
                raise GameError("Dicas já estão no máximo (8/8). Jogue uma carta ou dê uma dica.")
            idx = payload.get("card_index")
            hand = st["hands"][player_id]
            if not isinstance(idx, int) or idx < 0 or idx >= len(hand):
                raise GameError("Carta inválida.")

            card = hand.pop(idx)
            color = card["color"]
            num = card["number"]
            st["discard"].append({"color": color, "number": num})
            st["clues"] = min(st["max_clues"], st["clues"] + 1)

            msg = f"🗑 {actor_name} descartou {COLOR_LABELS[color]} {num} (+1 dica)."
            st["last_action"] = {
                "kind": "discard",
                "actor_id": player_id,
                "card": {"color": color, "number": num},
                "text": msg,
                "touched_indices": [],
                "target_id": None,
            }
            self._append_log(st, msg)
            deck_emptied = self._draw_if_available(st, player_id)
            status = self._advance_turn_or_finish(st, deck_emptied)
            return st, status

        if action == "give_clue":
            if st["clues"] <= 0:
                raise GameError("Sem fichas de dica disponíveis! Descarte ou jogue uma carta.")
            target_id = payload.get("target_player_id")
            if target_id not in player_ids or target_id == player_id:
                raise GameError("Escolha outro jogador para dar a dica.")

            clue_type = payload.get("clue_type")
            clue_value = payload.get("clue_value")
            target_hand = st["hands"][target_id]
            touched: list[int] = []

            if clue_type == "color":
                if clue_value not in st["colors"]:
                    raise GameError("Cor inválida para dica.")
                for i, c in enumerate(target_hand):
                    if c["color"] == clue_value:
                        c["known_color"] = clue_value
                        touched.append(i)
                clue_desc = COLOR_LABELS[clue_value]
            elif clue_type == "number":
                if not isinstance(clue_value, int) or clue_value not in (1, 2, 3, 4, 5):
                    raise GameError("Número inválido para dica.")
                for i, c in enumerate(target_hand):
                    if c["number"] == clue_value:
                        c["known_number"] = clue_value
                        touched.append(i)
                clue_desc = f"número {clue_value}"
            else:
                raise GameError("Tipo de dica inválido.")

            if not touched:
                raise GameError("A dica precisa apontar pelo menos 1 carta na mão do jogador.")

            st["clues"] -= 1
            target_name = self._player_name(st, target_id)
            plural = "carta" if len(touched) == 1 else "cartas"
            msg = f"💡 {actor_name} deu dica para {target_name}: {len(touched)} {plural} {clue_desc}."
            st["last_action"] = {
                "kind": "clue",
                "actor_id": player_id,
                "target_id": target_id,
                "clue_type": clue_type,
                "clue_value": clue_value,
                "touched_indices": touched,
                "text": msg,
            }
            self._append_log(st, msg)
            status = self._advance_turn_or_finish(st, deck_just_emptied=False)
            return st, status

        raise GameError(f"Ação desconhecida: {action}")

    def get_client_state(self, state: dict[str, Any], player_id: str) -> dict[str, Any]:
        is_finished = state["phase"] == "finished"
        player_ids = {p["id"] for p in state["players"]}
        is_spectator_or_screen = player_id not in player_ids

        visible_hands: dict[str, list[dict[str, Any]]] = {}
        for pid, hand in state["hands"].items():
            # Hide own cards (and hide all cards from Modo Tela / spectators so no one cheats on TV)
            hide_cards = (not is_finished) and (pid == player_id or is_spectator_or_screen)
            cards_out: list[dict[str, Any]] = []
            for card in hand:
                if hide_cards:
                    cards_out.append(
                        {
                            "id": card["id"],
                            "hidden": True,
                            "color": None,
                            "number": None,
                            "known_color": card["known_color"],
                            "known_number": card["known_number"],
                        }
                    )
                else:
                    cards_out.append(
                        {
                            "id": card["id"],
                            "hidden": False,
                            "color": card["color"],
                            "number": card["number"],
                            "known_color": card["known_color"],
                            "known_number": card["known_number"],
                        }
                    )
            visible_hands[pid] = cards_out

        fireworks_sum = self._fireworks_sum(state)
        max_score = self._max_score(state)
        exploded = state["result"] == "exploded"
        final_score = 0 if exploded else fireworks_sum

        return {
            "players": state["players"],
            "colors": state["colors"],
            "rainbow": state["rainbow"],
            "round_number": state["round_number"],
            "deck_count": len(state["deck"]),
            "hands": visible_hands,
            "stacks": state["stacks"],
            "discard": state["discard"],
            "clues": state["clues"],
            "max_clues": state["max_clues"],
            "fuses": state["fuses"],
            "max_fuses": state["max_fuses"],
            "turn_index": state["turn_index"],
            "current_player_id": self._current_player_id(state),
            "final_turns_remaining": state["final_turns_remaining"],
            "phase": state["phase"],
            "result": state["result"],
            "score": final_score,
            "fireworks_sum": fireworks_sum,
            "max_score": max_score,
            "rating": _score_rating(final_score, max_score, exploded) if is_finished else None,
            "last_action": state["last_action"],
            "log": state["log"],
        }
