import copy
import random
from typing import Any

from backend.games.base import BaseGame, GameError


def _make_base_deck() -> list[dict[str, Any]]:
    deck: list[dict[str, Any]] = []
    # Official Flip 7 number cards: one 0, one 1, two 2s, ..., twelve 12s (79 cards)
    deck.append({"kind": "number", "value": 0, "label": "0"})
    for n in range(1, 13):
        for _ in range(n):
            deck.append({"kind": "number", "value": n, "label": str(n)})

    # Official modifier cards (6 cards)
    for mod in (2, 4, 6, 8, 10):
        deck.append({"kind": "modifier", "value": mod, "label": f"+{mod}"})
    deck.append({"kind": "multiplier", "value": 2, "label": "×2"})

    # Official action cards (9 cards)
    for _ in range(3):
        deck.append({"kind": "action", "action": "freeze", "label": "Congelar"})
    for _ in range(3):
        deck.append({"kind": "action", "action": "flip_three", "label": "Comprar 3"})
    for _ in range(3):
        deck.append({"kind": "action", "action": "second_chance", "label": "2ª Chance"})

    return deck


def _make_vengeance_expansion() -> list[dict[str, Any]]:
    """Expansion 'Vingança' cards: high-interaction actions & modifiers."""
    cards: list[dict[str, Any]] = [
        {"kind": "multiplier", "value": 3, "label": "×3"},
    ]
    for _ in range(2):
        cards.append({"kind": "action", "action": "flip_four", "label": "Comprar 4"})
    for _ in range(2):
        cards.append({"kind": "action", "action": "steal_highest", "label": "Roubar Maior"})
    for _ in range(2):
        cards.append({"kind": "action", "action": "sabotage_minus5", "label": "Sabotagem -5"})
    for _ in range(2):
        cards.append({"kind": "action", "action": "swap_hands", "label": "Trocar Mão"})
    return cards


def calculate_hand_score(hand: dict[str, Any]) -> dict[str, int]:
    """Calculate exact Flip 7 score for a player's current round hand."""
    if hand.get("status") == "busted":
        return {"number_sum": 0, "multiplier": 1, "modifier_sum": 0, "flip7_bonus": 0, "total": 0}

    numbers = hand.get("numbers", [])
    number_sum = sum(numbers)
    mult = 1
    for m in hand.get("multipliers", []):
        mult *= m
    modifier_sum = sum(hand.get("modifiers", []))
    flip7_bonus = 15 if len(numbers) >= 7 else 0
    total = max(0, number_sum * mult + modifier_sum + flip7_bonus)
    return {
        "number_sum": number_sum,
        "multiplier": mult,
        "modifier_sum": modifier_sum,
        "flip7_bonus": flip7_bonus,
        "total": total,
    }


class Flip7Game(BaseGame):
    game_type = "flip7"
    title = "FLIP 7"
    subtitle = "PUSH YOUR LUCK // CARTAS & EXPANSÕES"
    description = (
        "Compre cartas sem repetir números! Faça 7 números diferentes para ganhar +15 de bônus "
        "ou pare antes de estourar. Pontuação automática e contador de números restantes na Tela."
    )
    min_players = 2
    max_players = 12
    accent_color = "#ff7b00"

    def _empty_hand(self) -> dict[str, Any]:
        return {
            "numbers": [],
            "modifiers": [],
            "multipliers": [],
            "second_chance": False,
            "busted_card": None,
            "status": "active",  # active | stayed | frozen | busted | flip7
        }

    def create_initial_state(
        self, players: list[dict[str, str]], options: dict[str, Any] | None = None
    ) -> dict[str, Any]:
        if len(players) < self.min_players:
            raise GameError(f"Flip 7 precisa de pelo menos {self.min_players} jogadores.")
        if len(players) > self.max_players:
            raise GameError(f"Máximo de {self.max_players} jogadores.")

        options = options or {}
        with_expansion = bool(options.get("expansion", True))
        target_score = int(options.get("target_score", 200))
        if target_score not in (100, 200):
            target_score = 200

        deck = _make_base_deck()
        if with_expansion:
            deck.extend(_make_vengeance_expansion())
        random.shuffle(deck)

        order = [{"id": p["id"], "name": p["name"]} for p in players]
        random.shuffle(order)

        hands = {p["id"]: self._empty_hand() for p in order}
        totals = {p["id"]: 0 for p in order}

        state: dict[str, Any] = {
            "players": order,
            "expansion": with_expansion,
            "target_score": target_score,
            "round_number": 1,
            "deck": deck,
            "discard": [],
            "hands": hands,
            "total_scores": totals,
            "last_round_scores": {},
            "turn_index": 0,
            "dealer_index": 0,
            "phase": "playing",  # playing | pending_target | round_end | finished
            "pending_action": None,  # {actor_id, card, reason}
            "forced_draws": None,  # {target_id, remaining, return_turn_index}
            "last_event": "Partida iniciada! Boa sorte!",
            "winner_ids": [],
        }
        return state

    def _player_name(self, state: dict[str, Any], pid: str) -> str:
        for p in state["players"]:
            if p["id"] == pid:
                return p["name"]
        return "?"

    def _active_player_ids(self, state: dict[str, Any]) -> list[str]:
        return [p["id"] for p in state["players"] if state["hands"][p["id"]]["status"] == "active"]

    def _draw_card(self, state: dict[str, Any]) -> dict[str, Any]:
        if not state["deck"]:
            if not state["discard"]:
                # Extreme edge case: rebuild fresh deck excluding cards currently on table
                state["deck"] = _make_base_deck()
                if state["expansion"]:
                    state["deck"].extend(_make_vengeance_expansion())
                random.shuffle(state["deck"])
            else:
                state["deck"] = list(state["discard"])
                state["discard"] = []
                random.shuffle(state["deck"])
        return state["deck"].pop()

    def _discard_hand_cards(self, state: dict[str, Any], hand: dict[str, Any]) -> None:
        for n in hand["numbers"]:
            state["discard"].append({"kind": "number", "value": n, "label": str(n)})
        if hand.get("busted_card") is not None:
            bc = hand["busted_card"]
            state["discard"].append({"kind": "number", "value": bc, "label": str(bc)})
        for m in hand["modifiers"]:
            if m == -5:
                state["discard"].append({"kind": "action", "action": "sabotage_minus5", "label": "Sabotagem -5"})
            else:
                state["discard"].append({"kind": "modifier", "value": m, "label": f"+{m}"})
        for mul in hand["multipliers"]:
            state["discard"].append({"kind": "multiplier", "value": mul, "label": f"×{mul}"})
        if hand["second_chance"]:
            state["discard"].append({"kind": "action", "action": "second_chance", "label": "2ª Chance"})

    def _end_round(self, state: dict[str, Any], reason: str) -> str:
        round_scores: dict[str, int] = {}
        for p in state["players"]:
            pid = p["id"]
            pts = calculate_hand_score(state["hands"][pid])["total"]
            round_scores[pid] = pts
            state["total_scores"][pid] += pts
            self._discard_hand_cards(state, state["hands"][pid])

        state["last_round_scores"] = round_scores
        state["pending_action"] = None
        state["forced_draws"] = None
        state["last_event"] = reason

        # Check win condition
        leaders = [pid for pid, sc in state["total_scores"].items() if sc >= state["target_score"]]
        if leaders:
            max_score = max(state["total_scores"].values())
            state["winner_ids"] = [pid for pid, sc in state["total_scores"].items() if sc == max_score]
            state["phase"] = "finished"
            return "finished"

        state["phase"] = "round_end"
        return "in_progress"

    def _advance_turn(self, state: dict[str, Any]) -> str:
        active = self._active_player_ids(state)
        if not active:
            return self._end_round(state, "Rodada encerrada! Pontuações somadas.")

        n = len(state["players"])
        for offset in range(1, n + 1):
            idx = (state["turn_index"] + offset) % n
            pid = state["players"][idx]["id"]
            if state["hands"][pid]["status"] == "active":
                state["turn_index"] = idx
                return "in_progress"
        return self._end_round(state, "Rodada encerrada! Pontuações somadas.")

    def _apply_drawn_card(self, state: dict[str, Any], pid: str, card: dict[str, Any], from_forced: bool = False) -> str:
        hand = state["hands"][pid]
        pname = self._player_name(state, pid)
        kind = card["kind"]

        if kind == "number":
            val = card["value"]
            if val in hand["numbers"]:
                if hand["second_chance"]:
                    hand["second_chance"] = False
                    state["discard"].append(card)
                    state["discard"].append({"kind": "action", "action": "second_chance", "label": "2ª Chance"})
                    state["last_event"] = f"🛡 {pname} repetiu {val}, mas usou 2ª Chance e sobreviveu!"
                else:
                    hand["status"] = "busted"
                    hand["busted_card"] = val
                    state["last_event"] = f"💥 {pname} tirou {val} repetido e ESTOUROU! (0 pts)"
            else:
                hand["numbers"].append(val)
                hand["numbers"].sort()
                state["last_event"] = f"🃏 {pname} comprou o número {val}."
                if len(hand["numbers"]) >= 7:
                    hand["status"] = "flip7"
                    return self._end_round(state, f"🔥 FLIP 7! {pname} completou 7 números diferentes (+15 bônus)!")
            return "in_progress"

        if kind == "modifier":
            hand["modifiers"].append(card["value"])
            state["last_event"] = f"⚡ {pname} ganhou modificador {card['label']}!"
            return "in_progress"

        if kind == "multiplier":
            hand["multipliers"].append(card["value"])
            state["last_event"] = f"🔥 {pname} ganhou multiplicador {card['label']}!"
            return "in_progress"

        if kind == "action":
            act = card["action"]
            if act == "second_chance":
                if not hand["second_chance"]:
                    hand["second_chance"] = True
                    state["last_event"] = f"🛡 {pname} recebeu 2ª Chance!"
                    return "in_progress"
                # Already has Second Chance -> give to another active player without one, or discard
                eligible = [
                    ap for ap in self._active_player_ids(state)
                    if ap != pid and not state["hands"][ap]["second_chance"]
                ]
                if not eligible:
                    state["discard"].append(card)
                    state["last_event"] = f"🛡 {pname} já tinha 2ª Chance (carta descartada)."
                    return "in_progress"
                state["phase"] = "pending_target"
                state["pending_action"] = {
                    "actor_id": pid,
                    "card": card,
                    "eligible_ids": eligible,
                    "prompt": f"Escolha quem vai receber a 2ª Chance extra",
                }
                state["last_event"] = f"🛡 {pname} tirou uma 2ª Chance extra — escolha para quem dar!"
                return "in_progress"

            # Targeted actions
            active = self._active_player_ids(state)
            if act in ("freeze", "flip_three", "flip_four", "sabotage_minus5"):
                eligible = active
            elif act in ("steal_highest", "swap_hands"):
                eligible = [ap for ap in active if ap != pid and len(state["hands"][ap]["numbers"]) > 0]
                if not eligible:
                    state["discard"].append(card)
                    state["last_event"] = f"⚡ {pname} tirou {card['label']}, mas não há alvos com cartas."
                    return "in_progress"
            else:
                eligible = active

            if len(eligible) == 1 and not from_forced:
                # Auto-resolve if only one valid target
                return self._resolve_target_action(state, pid, card, eligible[0])

            state["phase"] = "pending_target"
            state["pending_action"] = {
                "actor_id": pid,
                "card": card,
                "eligible_ids": eligible,
                "prompt": f"Escolha o alvo de {card['label']}",
            }
            state["last_event"] = f"⚡ {pname} tirou {card['label']}! Escolha o alvo."
            return "in_progress"

        return "in_progress"

    def _resolve_target_action(
        self, state: dict[str, Any], actor_id: str, card: dict[str, Any], target_id: str
    ) -> str:
        act = card["action"]
        aname = self._player_name(state, actor_id)
        tname = self._player_name(state, target_id)
        thand = state["hands"][target_id]
        ahand = state["hands"][actor_id]

        state["pending_action"] = None
        state["phase"] = "playing"

        if act == "second_chance":
            thand["second_chance"] = True
            state["last_event"] = f"🛡 {aname} passou 2ª Chance para {tname}!"
            return "in_progress"

        if act == "freeze":
            thand["status"] = "frozen"
            state["discard"].append(card)
            pts = calculate_hand_score(thand)["total"]
            state["last_event"] = f"❄ {aname} CONGELOU {tname} (salvou {pts} pts)!"
            return "in_progress"

        if act == "sabotage_minus5":
            thand["modifiers"].append(-5)
            state["last_event"] = f"💣 {aname} jogou Sabotagem -5 em {tname}!"
            return "in_progress"

        if act == "steal_highest":
            state["discard"].append(card)
            if thand["numbers"]:
                stolen = max(thand["numbers"])
                thand["numbers"].remove(stolen)
                if stolen in ahand["numbers"]:
                    state["discard"].append({"kind": "number", "value": stolen, "label": str(stolen)})
                    state["last_event"] = f"🦝 {aname} roubou {stolen} de {tname} e destruiu (já tinha esse número)!"
                else:
                    ahand["numbers"].append(stolen)
                    ahand["numbers"].sort()
                    state["last_event"] = f"🦝 {aname} ROUBOU o número {stolen} de {tname}!"
                    if len(ahand["numbers"]) >= 7:
                        ahand["status"] = "flip7"
                        return self._end_round(state, f"🔥 FLIP 7! {aname} completou 7 números ao roubar {stolen}!")
            return "in_progress"

        if act == "swap_hands":
            state["discard"].append(card)
            ahand["numbers"], thand["numbers"] = thand["numbers"], ahand["numbers"]
            state["last_event"] = f"🔄 {aname} TROCOU todas as cartas de número com {tname}!"
            return "in_progress"

        if act in ("flip_three", "flip_four"):
            count = 3 if act == "flip_three" else 4
            state["discard"].append(card)
            state["last_event"] = f"⚡ {aname} mandou {tname} COMPRAR {count} CARTAS!"
            for _ in range(count):
                if thand["status"] != "active" or state["phase"] != "playing":
                    break
                drawn = self._draw_card(state)
                res = self._apply_drawn_card(state, target_id, drawn, from_forced=True)
                if res == "finished" or state["phase"] in ("round_end", "finished"):
                    return res
                if state["phase"] == "pending_target":
                    # Stop forced draws cleanly after resolving a nested target card
                    break
            return "in_progress"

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
        current_pid = new_state["players"][new_state["turn_index"]]["id"]

        if action == "hit":
            if new_state["phase"] != "playing":
                raise GameError("Não é possível comprar carta agora.")
            if player_id != current_pid and not is_host:
                raise GameError("Aguarde a sua vez!")
            card = self._draw_card(new_state)
            res = self._apply_drawn_card(new_state, current_pid, card)
            if new_state["phase"] == "playing":
                res = self._advance_turn(new_state)
            return new_state, res

        if action == "stay":
            if new_state["phase"] != "playing":
                raise GameError("Não é possível parar agora.")
            if player_id != current_pid and not is_host:
                raise GameError("Aguarde a sua vez!")
            hand = new_state["hands"][current_pid]
            if not hand["numbers"] and not hand["modifiers"]:
                raise GameError("Compre pelo menos 1 carta antes de parar!")
            hand["status"] = "stayed"
            pts = calculate_hand_score(hand)["total"]
            new_state["last_event"] = f"🛑 {self._player_name(new_state, current_pid)} PAROU e garantiu {pts} pontos!"
            res = self._advance_turn(new_state)
            return new_state, res

        if action == "choose_target":
            if new_state["phase"] != "pending_target" or not new_state["pending_action"]:
                raise GameError("Nenhuma carta aguardando alvo.")
            pa = new_state["pending_action"]
            if player_id != pa["actor_id"] and not is_host:
                raise GameError("Apenas quem tirou a carta (ou o Mestre) escolhe o alvo.")
            target_id = payload.get("target_player_id")
            if target_id not in pa["eligible_ids"]:
                raise GameError("Alvo inválido.")
            res = self._resolve_target_action(new_state, pa["actor_id"], pa["card"], target_id)
            if new_state["phase"] == "playing":
                res = self._advance_turn(new_state)
            return new_state, res

        if action == "next_round":
            if new_state["phase"] != "round_end":
                raise GameError("A rodada ainda não terminou.")
            if not is_host and player_id not in {p["id"] for p in new_state["players"]}:
                # Allow Tela (screen) or host to advance round
                pass
            new_state["round_number"] += 1
            new_state["dealer_index"] = (new_state["dealer_index"] + 1) % len(new_state["players"])
            new_state["turn_index"] = new_state["dealer_index"]
            new_state["hands"] = {p["id"]: self._empty_hand() for p in new_state["players"]}
            new_state["phase"] = "playing"
            new_state["pending_action"] = None
            new_state["last_event"] = f"Rodada #{new_state['round_number']} iniciada!"
            return new_state, "in_progress"

        raise GameError(f"Ação desconhecida no Flip 7: {action}")

    def get_client_state(self, state: dict[str, Any], player_id: str) -> dict[str, Any]:
        # Count ONLY remaining NUMBER cards (0..12) in the draw deck
        remaining_numbers = {str(n): 0 for n in range(13)}
        for card in state["deck"]:
            if card.get("kind") == "number":
                key = str(card["value"])
                remaining_numbers[key] = remaining_numbers.get(key, 0) + 1

        max_per_number = {str(n): (1 if n == 0 else n) for n in range(13)}

        hands_with_scores: dict[str, Any] = {}
        for p in state["players"]:
            pid = p["id"]
            h = state["hands"][pid]
            hands_with_scores[pid] = {
                **h,
                "score_breakdown": calculate_hand_score(h),
            }

        current_pid = (
            state["players"][state["turn_index"]]["id"]
            if state["phase"] in ("playing", "pending_target")
            else None
        )

        return {
            "game_type": self.game_type,
            "expansion": state["expansion"],
            "target_score": state["target_score"],
            "round_number": state["round_number"],
            "players": state["players"],
            "hands": hands_with_scores,
            "total_scores": state["total_scores"],
            "last_round_scores": state["last_round_scores"],
            "current_player_id": current_pid,
            "phase": state["phase"],
            "pending_action": state["pending_action"],
            "last_event": state["last_event"],
            "winner_ids": state["winner_ids"],
            "deck_count": len(state["deck"]),
            "remaining_numbers": remaining_numbers,
            "max_per_number": max_per_number,
        }
