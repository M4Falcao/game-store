from __future__ import annotations

import copy
import random
from typing import Any

from backend.games.base import BaseGame, GameError

# (infiltrados_comuns, lider_secreto_conhece_infiltrados)
ROLE_CONFIG: dict[int, tuple[int, bool]] = {
    5: (1, True),
    6: (1, True),
    7: (2, False),
    8: (2, False),
    9: (3, False),
    10: (3, False),
}


def _power_for_authoritarian_law(num_players: int, enacted_count: int) -> str | None:
    """Return presidential power unlocked by the N-th authoritarian law (1-indexed)."""
    if enacted_count == 1:
        return "investigate" if num_players >= 9 else None
    if enacted_count == 2:
        return "investigate" if num_players >= 7 else None
    if enacted_count == 3:
        return "peek_deck" if num_players <= 6 else "special_election"
    if enacted_count in (4, 5):
        return "execute"
    return None


POWER_LABELS: dict[str, str] = {
    "investigate": "🔍 Investigar Partido",
    "peek_deck": "👁 Espiar 3 Leis",
    "special_election": "⚡ Eleição Especial",
    "execute": "⚖️ Cassar Mandato",
}


class ParlamentoGame(BaseGame):
    game_type = "parlamento"
    title = "PARLAMENTO SECRETO"
    subtitle = "BLEFE POLÍTICO • 5–10 JOGADORES"
    description = (
        "Reformistas vs. Infiltrados e seu Líder Secreto! "
        "Elejam o Chanceler, puxem 3 leis em segredo, blefem sobre os descartes e ativem poderes presidenciais."
    )
    min_players = 5
    max_players = 10

    def _new_deck(self) -> list[str]:
        deck = ["reformist"] * 6 + ["authoritarian"] * 11
        random.shuffle(deck)
        return deck

    def _ensure_deck(self, state: dict[str, Any], needed: int = 3) -> None:
        if len(state["deck"]) < needed:
            state["deck"].extend(state["discard"])
            state["discard"] = []
            random.shuffle(state["deck"])

    def _alive_players(self, state: dict[str, Any]) -> list[dict[str, str]]:
        dead = set(state["dead_ids"])
        return [p for p in state["players"] if p["id"] not in dead]

    def _eligible_chancellors(self, state: dict[str, Any]) -> list[str]:
        alive = self._alive_players(state)
        pres_id = state["president_id"]
        blocked = {pres_id}
        if state.get("last_chancellor_id"):
            blocked.add(state["last_chancellor_id"])
        if len(alive) > 5 and state.get("last_president_id"):
            blocked.add(state["last_president_id"])
        return [p["id"] for p in alive if p["id"] not in blocked]

    def _advance_president(self, state: dict[str, Any]) -> None:
        dead = set(state["dead_ids"])
        players = state["players"]
        n = len(players)
        if state.get("special_next_president_id") and state["special_next_president_id"] not in dead:
            state["president_id"] = state["special_next_president_id"]
            state["special_next_president_id"] = None
            return
        idx = state["president_index"]
        for _ in range(n):
            idx = (idx + 1) % n
            if players[idx]["id"] not in dead:
                state["president_index"] = idx
                state["president_id"] = players[idx]["id"]
                return

    def create_initial_state(
        self,
        players: list[dict[str, str]],
        options: dict[str, Any] | None = None,
    ) -> dict[str, Any]:
        n = len(players)
        if n < self.min_players or n > self.max_players:
            raise GameError(f"Parlamento Secreto precisa de {self.min_players} a {self.max_players} jogadores.")

        order = [{"id": p["id"], "name": p["name"]} for p in players]
        random.shuffle(order)

        num_infiltrators, leader_knows = ROLE_CONFIG[n]
        pool = ["leader"] + ["infiltrator"] * num_infiltrators + ["reformist"] * (n - 1 - num_infiltrators)
        random.shuffle(pool)

        roles = {order[i]["id"]: pool[i] for i in range(n)}
        leader_id = next(pid for pid, r in roles.items() if r == "leader")
        infiltrator_ids = [pid for pid, r in roles.items() if r == "infiltrator"]

        return {
            "players": order,
            "roles": roles,
            "leader_id": leader_id,
            "infiltrator_ids": infiltrator_ids,
            "leader_knows_infiltrators": leader_knows,
            "dead_ids": [],
            "investigated_ids": [],
            "deck": self._new_deck(),
            "discard": [],
            "reformist_laws": 0,
            "authoritarian_laws": 0,
            "election_tracker": 0,
            "president_index": 0,
            "president_id": order[0]["id"],
            "special_next_president_id": None,
            "chancellor_id": None,
            "last_president_id": None,
            "last_chancellor_id": None,
            "votes": {},  # pid -> "yes" | "no"
            "last_votes": {},
            "hand": [],  # 3 cards for president_discard, 2 for chancellor_enact
            "peek_cards": [],
            "veto_proposed": False,
            "active_power": None,
            "power_result": None,  # private result for president (investigate / peek)
            "phase": "nominate",  # nominate | vote | president_discard | chancellor_enact | power | finished
            "winner": None,  # reformist | infiltrator
            "win_reason": "",
            "last_event": "Nova legislatura aberta! O Presidente deve indicar um Chanceler.",
            "seq": 1,
            "last_enacted": None,  # {"law": ..., "seq": ..., "chaos": bool}
        }

    def _enact_law(self, state: dict[str, Any], law: str, chaos: bool = False) -> tuple[dict[str, Any], str]:
        if law == "reformist":
            state["reformist_laws"] += 1
        else:
            state["authoritarian_laws"] += 1

        state["last_enacted"] = {"law": law, "seq": state["seq"], "chaos": chaos}
        label = "LEI REFORMISTA 🔵" if law == "reformist" else "LEI AUTORITÁRIA 🔴"

        if state["reformist_laws"] >= 5:
            state["phase"] = "finished"
            state["winner"] = "reformist"
            state["win_reason"] = "5 Leis Reformistas aprovadas! Os Reformistas venceram!"
            state["last_event"] = f"{label} aprovada! Vitória dos Reformistas!"
            return state, "finished"

        if state["authoritarian_laws"] >= 6:
            state["phase"] = "finished"
            state["winner"] = "infiltrator"
            state["win_reason"] = "6 Leis Autoritárias aprovadas! Os Infiltrados tomaram o Parlamento!"
            state["last_event"] = f"{label} aprovada! Vitória dos Infiltrados!"
            return state, "finished"

        if not chaos and law == "authoritarian":
            power = _power_for_authoritarian_law(len(state["players"]), state["authoritarian_laws"])
            if power:
                state["active_power"] = power
                state["power_result"] = None
                state["phase"] = "power"
                if power == "peek_deck":
                    self._ensure_deck(state, 3)
                    state["peek_cards"] = list(state["deck"][:3])
                    state["last_event"] = f"{label} aprovada! Poder presidencial: 👁 Espiar as próximas 3 leis."
                else:
                    state["last_event"] = f"{label} aprovada! Poder presidencial ativado: {POWER_LABELS[power]}."
                return state, "in_progress"

        state["last_event"] = (
            f"CAOS! {label} foi promulgada automaticamente do topo do baralho!"
            if chaos
            else f"{label} aprovada no Parlamento!"
        )
        state["chancellor_id"] = None
        state["hand"] = []
        state["veto_proposed"] = False
        self._advance_president(state)
        state["phase"] = "nominate"
        return state, "in_progress"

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
        dead = set(new_state["dead_ids"])
        player_map = {p["id"]: p["name"] for p in new_state["players"]}

        if action == "nominate_chancellor":
            if new_state["phase"] != "nominate":
                raise GameError("Não estamos na fase de indicação.")
            if player_id != new_state["president_id"] and not is_host:
                raise GameError("Apenas o Presidente pode indicar o Chanceler.")
            target_id = str(payload.get("target_id", ""))
            if target_id not in self._eligible_chancellors(new_state):
                raise GameError("Este jogador não pode ser indicado como Chanceler agora.")
            new_state["chancellor_id"] = target_id
            new_state["votes"] = {}
            new_state["phase"] = "vote"
            new_state["last_event"] = (
                f"{player_map.get(new_state['president_id'], '?')} indicou "
                f"{player_map.get(target_id, '?')} para Chanceler. Hora de votar!"
            )
            return new_state, "in_progress"

        if action == "cast_vote":
            if new_state["phase"] != "vote":
                raise GameError("Não estamos em votação.")
            if player_id in dead or player_id not in player_map:
                raise GameError("Apenas parlamentares ativos podem votar.")
            vote = str(payload.get("vote", ""))
            if vote not in ("yes", "no"):
                raise GameError("Voto inválido.")
            new_state["votes"][player_id] = vote

            alive_ids = [p["id"] for p in self._alive_players(new_state)]
            if len(new_state["votes"]) >= len(alive_ids):
                yes_count = sum(1 for v in new_state["votes"].values() if v == "yes")
                new_state["last_votes"] = dict(new_state["votes"])
                approved = yes_count > len(alive_ids) / 2

                if approved:
                    new_state["election_tracker"] = 0
                    new_state["last_president_id"] = new_state["president_id"]
                    new_state["last_chancellor_id"] = new_state["chancellor_id"]

                    # Check Leader elected Chancellor win condition!
                    if (
                        new_state["authoritarian_laws"] >= 3
                        and new_state["chancellor_id"] == new_state["leader_id"]
                    ):
                        new_state["phase"] = "finished"
                        new_state["winner"] = "infiltrator"
                        new_state["win_reason"] = (
                            f"{player_map.get(new_state['leader_id'], '?')} (Líder Secreto) foi eleito Chanceler "
                            "com 3+ Leis Autoritárias aprovadas!"
                        )
                        new_state["last_event"] = "👑 O Líder Secreto assumiu como Chanceler! Vitória dos Infiltrados!"
                        return new_state, "finished"

                    self._ensure_deck(new_state, 3)
                    new_state["hand"] = [new_state["deck"].pop(0) for _ in range(3)]
                    new_state["veto_proposed"] = False
                    new_state["phase"] = "president_discard"
                    new_state["last_event"] = (
                        f"Governo APROVADO ({yes_count}/{len(alive_ids)})! "
                        f"O Presidente está escolhendo qual lei descartar."
                    )
                    return new_state, "in_progress"

                # Rejected!
                new_state["election_tracker"] += 1
                if new_state["election_tracker"] >= 3:
                    new_state["election_tracker"] = 0
                    new_state["last_president_id"] = None
                    new_state["last_chancellor_id"] = None
                    self._ensure_deck(new_state, 1)
                    top_law = new_state["deck"].pop(0)
                    return self._enact_law(new_state, top_law, chaos=True)

                new_state["chancellor_id"] = None
                self._advance_president(new_state)
                new_state["phase"] = "nominate"
                new_state["last_event"] = (
                    f"Governo REJEITADO ({yes_count}/{len(alive_ids)} SIM). "
                    f"Caos: {new_state['election_tracker']}/3."
                )
            return new_state, "in_progress"

        if action == "president_discard":
            if new_state["phase"] != "president_discard":
                raise GameError("Não é a fase de descarte do Presidente.")
            if player_id != new_state["president_id"]:
                raise GameError("Apenas o Presidente pode descartar uma lei agora.")
            idx = int(payload.get("index", -1))
            if idx < 0 or idx >= len(new_state["hand"]):
                raise GameError("Carta inválida.")
            discarded = new_state["hand"].pop(idx)
            new_state["discard"].append(discarded)
            new_state["phase"] = "chancellor_enact"
            new_state["last_event"] = (
                f"O Presidente descartou 1 lei e passou 2 para "
                f"{player_map.get(new_state['chancellor_id'], 'Chanceler')}."
            )
            return new_state, "in_progress"

        if action == "chancellor_enact":
            if new_state["phase"] != "chancellor_enact":
                raise GameError("Não é a fase de promulgação do Chanceler.")
            if player_id != new_state["chancellor_id"]:
                raise GameError("Apenas o Chanceler pode aprovar uma lei agora.")
            idx = int(payload.get("index", -1))
            if idx < 0 or idx >= len(new_state["hand"]):
                raise GameError("Carta inválida.")
            chosen = new_state["hand"].pop(idx)
            new_state["discard"].extend(new_state["hand"])
            new_state["hand"] = []
            return self._enact_law(new_state, chosen, chaos=False)

        if action == "propose_veto":
            if new_state["phase"] != "chancellor_enact" or new_state["authoritarian_laws"] < 5:
                raise GameError("O Poder de Veto só está disponível com 5 Leis Autoritárias.")
            if player_id != new_state["chancellor_id"]:
                raise GameError("Apenas o Chanceler pode propor o Veto.")
            new_state["veto_proposed"] = True
            new_state["last_event"] = "O Chanceler propôs VETO! O Presidente aceita descartar as 2 leis?"
            return new_state, "in_progress"

        if action == "respond_veto":
            if new_state["phase"] != "chancellor_enact" or not new_state.get("veto_proposed"):
                raise GameError("Nenhum veto pendente.")
            if player_id != new_state["president_id"]:
                raise GameError("Apenas o Presidente pode responder ao Veto.")
            accept = bool(payload.get("accept"))
            new_state["veto_proposed"] = False
            if accept:
                new_state["discard"].extend(new_state["hand"])
                new_state["hand"] = []
                new_state["election_tracker"] += 1
                if new_state["election_tracker"] >= 3:
                    new_state["election_tracker"] = 0
                    self._ensure_deck(new_state, 1)
                    return self._enact_law(new_state, new_state["deck"].pop(0), chaos=True)
                new_state["chancellor_id"] = None
                self._advance_president(new_state)
                new_state["phase"] = "nominate"
                new_state["last_event"] = f"VETO ACEITO! Leis descartadas (Caos: {new_state['election_tracker']}/3)."
            else:
                new_state["last_event"] = "VETO RECUSADO! O Chanceler é obrigado a aprovar uma das 2 leis."
            return new_state, "in_progress"

        if action == "use_power":
            if new_state["phase"] != "power":
                raise GameError("Nenhum poder presidencial ativo.")
            if player_id != new_state["president_id"] and not is_host:
                raise GameError("Apenas o Presidente pode usar este poder.")
            power = new_state["active_power"]

            if power == "peek_deck":
                new_state["peek_cards"] = []
                new_state["active_power"] = None
                new_state["chancellor_id"] = None
                self._advance_president(new_state)
                new_state["phase"] = "nominate"
                new_state["last_event"] = "O Presidente terminou de espiar o baralho."
                return new_state, "in_progress"

            target_id = str(payload.get("target_id", ""))
            alive_ids = [p["id"] for p in self._alive_players(new_state)]
            if target_id not in alive_ids or target_id == new_state["president_id"]:
                raise GameError("Escolha outro jogador ativo.")

            if power == "investigate":
                if target_id in new_state["investigated_ids"]:
                    raise GameError("Este jogador já foi investigado.")
                new_state["investigated_ids"].append(target_id)
                party = "reformist" if new_state["roles"][target_id] == "reformist" else "infiltrator"
                new_state["power_result"] = {
                    "type": "investigate",
                    "target_name": player_map.get(target_id, "?"),
                    "party": party,
                }
                new_state["active_power"] = "investigate_done"
                new_state["last_event"] = (
                    f"{player_map.get(new_state['president_id'], '?')} investigou o partido de "
                    f"{player_map.get(target_id, '?')}."
                )
                return new_state, "in_progress"

            if power == "investigate_done":
                new_state["power_result"] = None
                new_state["active_power"] = None
                new_state["chancellor_id"] = None
                self._advance_president(new_state)
                new_state["phase"] = "nominate"
                return new_state, "in_progress"

            if power == "special_election":
                new_state["special_next_president_id"] = target_id
                new_state["active_power"] = None
                new_state["chancellor_id"] = None
                self._advance_president(new_state)
                new_state["phase"] = "nominate"
                new_state["last_event"] = (
                    f"⚡ ELEIÇÃO ESPECIAL! {player_map.get(target_id, '?')} assume a Presidência."
                )
                return new_state, "in_progress"

            if power == "execute":
                new_state["dead_ids"].append(target_id)
                new_state["active_power"] = None
                new_state["chancellor_id"] = None
                if target_id == new_state["leader_id"]:
                    new_state["phase"] = "finished"
                    new_state["winner"] = "reformist"
                    new_state["win_reason"] = (
                        f"⚖️ {player_map.get(target_id, '?')} (Líder Secreto) teve o mandato cassado! "
                        "Vitória imediata dos Reformistas!"
                    )
                    new_state["last_event"] = new_state["win_reason"]
                    return new_state, "finished"
                self._advance_president(new_state)
                new_state["phase"] = "nominate"
                new_state["last_event"] = (
                    f"⚖️ {player_map.get(target_id, '?')} foi cassado(a) e não era o Líder Secreto!"
                )
                return new_state, "in_progress"

        raise GameError(f"Ação desconhecida no Parlamento Secreto: {action}")

    def get_client_state(self, state: dict[str, Any], player_id: str) -> dict[str, Any]:
        my_role = state["roles"].get(player_id)
        is_finished = state["phase"] == "finished"
        is_pres = player_id == state["president_id"]
        is_chanc = player_id == state["chancellor_id"]

        known_infiltrators: list[str] = []
        known_leader: str | None = None
        if my_role == "infiltrator":
            known_infiltrators = [pid for pid in state["infiltrator_ids"] if pid != player_id]
            known_leader = state["leader_id"]
        elif my_role == "leader" and state["leader_knows_infiltrators"]:
            known_infiltrators = list(state["infiltrator_ids"])

        visible_hand: list[str] = []
        if state["phase"] == "president_discard" and is_pres:
            visible_hand = list(state["hand"])
        elif state["phase"] == "chancellor_enact" and is_chanc:
            visible_hand = list(state["hand"])

        return {
            "players": state["players"],
            "dead_ids": state["dead_ids"],
            "investigated_ids": state["investigated_ids"],
            "reformist_laws": state["reformist_laws"],
            "authoritarian_laws": state["authoritarian_laws"],
            "election_tracker": state["election_tracker"],
            "deck_count": len(state["deck"]),
            "president_id": state["president_id"],
            "chancellor_id": state["chancellor_id"],
            "eligible_chancellor_ids": self._eligible_chancellors(state) if state["phase"] == "nominate" else [],
            "phase": state["phase"],
            "votes_count": len(state["votes"]),
            "my_vote": state["votes"].get(player_id),
            "last_votes": state["last_votes"],
            "hand": visible_hand,
            "veto_unlocked": state["authoritarian_laws"] >= 5,
            "veto_proposed": state.get("veto_proposed", False),
            "active_power": state["active_power"],
            "peek_cards": state["peek_cards"] if (is_pres and state["active_power"] == "peek_deck") else [],
            "power_result": state["power_result"] if is_pres else None,
            "my_role": my_role,
            "known_infiltrators": known_infiltrators,
            "known_leader": known_leader,
            "all_roles": state["roles"] if is_finished else {},
            "winner": state["winner"],
            "win_reason": state["win_reason"],
            "last_event": state["last_event"],
            "seq": state.get("seq", 0),
            "last_enacted": state.get("last_enacted"),
        }
