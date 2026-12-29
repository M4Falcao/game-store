from __future__ import annotations

import copy
import random
from typing import Any

from backend.games.base import BaseGame, GameError

SUITS = [
    ("♠", "black"),
    ("♥", "red"),
    ("♦", "red"),
    ("♣", "black"),
]

RANKS: list[tuple[str, str, str, str]] = [
    ("A", "🌊", "CASCATA", "Todos começam juntos! Você só pode parar quando a pessoa anterior parar."),
    ("2", "👉", "VOCÊ!", "Aponte para alguém da mesa cumprir a prenda / beber."),
    ("3", "🙋", "EU!", "Azar o seu! Quem puxou a carta cumpre a prenda / bebe."),
    ("4", "🖐️", "MÃO NA MESA!", "Último a encostar a mão na mesa (ou no chão) cumpre!"),
    ("5", "🕺", "OS CARAS!", "Todos os homens da mesa (ou quem está à esquerda) cumprem!"),
    ("6", "💃", "AS MINAS!", "Todas as mulheres da mesa (ou quem está à direita) cumprem!"),
    ("7", "☝️", "DEDO PRO CÉU!", "Último a apontar o dedo para cima cumpre!"),
    ("8", "🤝", "PARCEIRO", "Escolha um parceiro: toda vez que você cumprir, essa pessoa vai junto!"),
    ("9", "🎤", "RIMA", "Diga uma palavra. Na roda, cada um diz uma rima — quem travar ou repetir perde!"),
    ("10", "🏷️", "CATEGORIA", "Escolha uma categoria (ex: frutas, séries). Quem travar ou repetir perde!"),
    ("J", "📜", "NOVA REGRA", "Crie uma regra para a mesa que vale até o final do baralho!"),
    ("Q", "❓", "MESTRE DAS PERGUNTAS", "Você é o Mestre das Perguntas! Quem responder sua pergunta (sem perguntar de volta) perde!"),
    ("K", "👑", "COPO DO REI", "Coloque um pouco no Copo Central! Quem tirar o 4º Rei vira o Copo do Rei inteiro!"),
]

RANK_INFO = {r: {"icon": icon, "title": title, "rule": rule} for r, icon, title, rule in RANKS}


class SuecaGame(BaseGame):
    game_type = "sueca"
    title = "SUECA // KING'S CUP"
    subtitle = "RING OF FIRE • BARALHO DE 52 CARTAS"
    description = (
        "Clássico jogo de roda com 52 cartas e regras icônicas: Cascata, Dedo pro Céu, Rima, "
        "Categoria, Nova Regra, Mestre das Perguntas e o temido 4º Rei no Copo Central!"
    )
    min_players = 2
    max_players = 20

    def _new_deck(self) -> list[dict[str, str]]:
        deck: list[dict[str, str]] = []
        for rank, icon, title, rule in RANKS:
            for suit, color in SUITS:
                deck.append(
                    {
                        "rank": rank,
                        "suit": suit,
                        "color": color,
                        "label": f"{rank}{suit}",
                        "icon": icon,
                        "title": title,
                        "rule": rule,
                    }
                )
        random.shuffle(deck)
        return deck

    def create_initial_state(
        self,
        players: list[dict[str, str]],
        options: dict[str, Any] | None = None,
    ) -> dict[str, Any]:
        order = [{"id": p["id"], "name": p["name"]} for p in players]
        random.shuffle(order)
        return {
            "players": order,
            "turn_index": 0,
            "deck": self._new_deck(),
            "drawn_count": 0,
            "kings_drawn": 0,
            "question_master": None,
            "current_card": None,
            "history": [],
            "round_number": 1,
            "phase": "playing",  # playing | finished
            "seq": 1,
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

        if action == "draw_card":
            if new_state["phase"] != "playing" or not new_state["deck"]:
                raise GameError("O baralho acabou! Inicie um novo baralho.")

            players = new_state["players"]
            current_p = players[new_state["turn_index"]] if players else {"id": player_id, "name": "Mesa"}
            drawer_name = current_p["name"]
            # Allow current player, host, or screen/table tap to draw smoothly
            if players and player_id != current_p["id"] and not is_host:
                # Still allow if passed via shared device, just credit the current turn player
                pass

            card = new_state["deck"].pop(0)
            new_state["drawn_count"] += 1
            if card["rank"] == "K":
                new_state["kings_drawn"] += 1
            if card["rank"] == "Q":
                new_state["question_master"] = drawer_name

            card_entry = {
                **card,
                "drawn_by": drawer_name,
                "kings_drawn": new_state["kings_drawn"],
                "is_fourth_king": card["rank"] == "K" and new_state["kings_drawn"] == 4,
                "seq": new_state["seq"],
            }
            new_state["current_card"] = card_entry
            hist = list(new_state.get("history", []))
            hist.insert(0, card_entry)
            new_state["history"] = hist[:10]

            if players:
                new_state["turn_index"] = (new_state["turn_index"] + 1) % len(players)

            if not new_state["deck"]:
                new_state["phase"] = "finished"
            return new_state, "in_progress"

        if action == "new_deck":
            new_state["deck"] = self._new_deck()
            new_state["drawn_count"] = 0
            new_state["kings_drawn"] = 0
            new_state["question_master"] = None
            new_state["current_card"] = None
            new_state["history"] = []
            new_state["round_number"] = int(new_state.get("round_number", 1)) + 1
            new_state["phase"] = "playing"
            return new_state, "in_progress"

        raise GameError(f"Ação desconhecida em Sueca: {action}")

    def get_client_state(self, state: dict[str, Any], player_id: str) -> dict[str, Any]:
        players = state["players"]
        next_player = players[state["turn_index"]] if players else None
        return {
            "players": players,
            "next_player_id": next_player["id"] if next_player else None,
            "next_player_name": next_player["name"] if next_player else "Mesa",
            "remaining_cards": len(state["deck"]),
            "drawn_count": state["drawn_count"],
            "kings_drawn": state["kings_drawn"],
            "question_master": state["question_master"],
            "current_card": state["current_card"],
            "history": state["history"],
            "round_number": state["round_number"],
            "phase": state["phase"],
            "seq": state.get("seq", 0),
        }
