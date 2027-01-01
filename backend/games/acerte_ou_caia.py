import copy
import random
import time
from typing import Any

from backend.games.acerte_ou_caia_questions import (
    EASY_QUESTIONS,
    HARD_QUESTIONS,
    MEDIUM_QUESTIONS,
    QUESTION_BANK,
)
from backend.games.base import BaseGame, GameError

DIFFICULTY_LABELS = {
    "facil": "Fácil",
    "medio": "Médio",
    "dificil": "Difícil",
}

DIFFICULTY_REVEAL_RATIO = {
    "facil": 0.45,
    "medio": 0.38,
    "dificil": 0.32,
}

# Mystery coin pairs: (side_a, side_b)
# Each side: {"kind": "cash"|"double"|"half"|"bankrupt", "value": int, "label": str}
COIN_TEMPLATES: list[tuple[dict[str, Any], dict[str, Any]]] = [
    (
        {"kind": "cash", "value": 5000, "label": "+R$ 5.000"},
        {"kind": "cash", "value": 15000, "label": "+R$ 15.000"},
    ),
    (
        {"kind": "cash", "value": 10000, "label": "+R$ 10.000"},
        {"kind": "cash", "value": 25000, "label": "+R$ 25.000"},
    ),
    (
        {"kind": "cash", "value": 15000, "label": "+R$ 15.000"},
        {"kind": "half", "value": 0, "label": "÷2 METADE"},
    ),
    (
        {"kind": "cash", "value": 20000, "label": "+R$ 20.000"},
        {"kind": "cash", "value": 5000, "label": "+R$ 5.000"},
    ),
    (
        {"kind": "cash", "value": 30000, "label": "+R$ 30.000"},
        {"kind": "bankrupt", "value": 0, "label": "💸 PERDE TUDO"},
    ),
    (
        {"kind": "double", "value": 0, "label": "⚡ DOBRA!"},
        {"kind": "cash", "value": 10000, "label": "+R$ 10.000"},
    ),
    (
        {"kind": "cash", "value": 25000, "label": "+R$ 25.000"},
        {"kind": "cash", "value": 50000, "label": "+R$ 50.000"},
    ),
]


def _mask_answer(answer: str, difficulty: str = "medio") -> str:
    """Create a TV-style masked hint, revealing fewer letters as difficulty increases."""
    chars = list(answer.upper())
    letter_indices = [i for i, ch in enumerate(chars) if ch.isalnum()]
    if not letter_indices:
        return answer.upper()

    ratio = DIFFICULTY_REVEAL_RATIO.get(difficulty, 0.38)
    reveal_count = max(1, min(len(letter_indices) - 1, round(len(letter_indices) * ratio)))
    revealed = set(random.sample(letter_indices, reveal_count))
    return "".join(ch if (not ch.isalnum() or i in revealed) else "_" for i, ch in enumerate(chars))


def _make_question_obj(difficulty: str, raw: tuple[str, str, str]) -> dict[str, Any]:
    cat, prompt, answer = raw
    return {
        "difficulty": difficulty,
        "difficulty_label": DIFFICULTY_LABELS.get(difficulty, "Médio"),
        "category": cat,
        "question": prompt,
        "answer": answer.upper(),
        "masked": _mask_answer(answer, difficulty=difficulty),
    }


def _format_brl(amount: int) -> str:
    return f"R$ {amount:,}".replace(",", ".")


class AcerteOuCaiaGame(BaseGame):
    game_type = "acerte_ou_caia"
    title = "ACERTE OU CAIA!"
    subtitle = "GAME SHOW // DUELOS & ALÇAPÃO"
    description = (
        "Duelos de perguntas com letras reveladas e cronômetro de 30s! "
        "Dificuldade progressiva (Fácil → Médio → Difícil) e sem vidas extras: errou, cai no buraco."
    )
    min_players = 2
    max_players = 12
    accent_color = "#ff9f1c"

    def _build_progressive_deck(self) -> tuple[list[dict[str, Any]], dict[str, int]]:
        """Build a match deck picking 5..20 random questions per tier, ordered Fácil -> Médio -> Difícil."""
        easy_n = random.randint(5, 20)
        med_n = random.randint(5, 20)
        hard_n = random.randint(5, 20)

        easy_pick = random.sample(EASY_QUESTIONS, min(easy_n, len(EASY_QUESTIONS)))
        med_pick = random.sample(MEDIUM_QUESTIONS, min(med_n, len(MEDIUM_QUESTIONS)))
        hard_pick = random.sample(HARD_QUESTIONS, min(hard_n, len(HARD_QUESTIONS)))

        deck = (
            [_make_question_obj("facil", q) for q in easy_pick]
            + [_make_question_obj("medio", q) for q in med_pick]
            + [_make_question_obj("dificil", q) for q in hard_pick]
        )
        counts = {"facil": len(easy_pick), "medio": len(med_pick), "dificil": len(hard_pick)}
        return deck, counts

    def _draw_question(self, state: dict[str, Any]) -> dict[str, Any]:
        if not state["question_deck"]:
            # If a very long match exhausts the initial progressive deck, keep refilling with hard questions
            hard_refill = list(HARD_QUESTIONS)
            random.shuffle(hard_refill)
            state["question_deck"] = [_make_question_obj("dificil", q) for q in hard_refill]
        return state["question_deck"].pop(0)

    def _make_coin(self) -> dict[str, Any]:
        a, b = random.choice(COIN_TEMPLATES)
        sides = [copy.deepcopy(a), copy.deepcopy(b)]
        random.shuffle(sides)
        return {"A": sides[0], "B": sides[1], "picked": None}

    def _standing_ids(self, state: dict[str, Any]) -> list[str]:
        return [p["id"] for p in state["players"] if p["id"] not in state["eliminated_ids"]]

    def _player_name(self, state: dict[str, Any], pid: str | None) -> str:
        if not pid:
            return "?"
        for p in state["players"]:
            if p["id"] == pid:
                return p["name"]
        return "?"

    def _deal_state(
        self,
        players: list[dict[str, str]],
        duration: int,
        round_number: int,
    ) -> dict[str, Any]:
        order = [{"id": p["id"], "name": p["name"]} for p in players]
        random.shuffle(order)
        leader_id = order[0]["id"]
        deck, tier_counts = self._build_progressive_deck()

        return {
            "players": order,
            "round_number": round_number,
            "duration": duration,
            "final_duration": 120,
            "leader_id": leader_id,
            "challenger_id": None,
            "active_player_id": None,
            "eliminated_ids": [],
            "pot": 0,
            "final_prize": 0,
            "phase": "choose_opponent",  # choose_opponent | duel | coin_pick | coin_result | final_offer | final_challenge | finished
            "question_deck": deck,
            "tier_counts": tier_counts,
            "current_question": None,
            "last_answer_reveal": None,
            "timer_started_at": None,
            "timer_ends_at": None,
            "coin": None,
            "final_queue": [],
            "final_solved": 0,
            "final_total": 10,
            "winner_id": None,
            "outcome": None,  # took_half | won_final | fell_final
            "last_event": f"👑 {order[0]['name']} começa como Líder! Escolha um adversário para o duelo.",
        }

    def create_initial_state(
        self, players: list[dict[str, str]], options: dict[str, Any] | None = None
    ) -> dict[str, Any]:
        if len(players) < self.min_players:
            raise GameError(f"Acerte ou Caia precisa de pelo menos {self.min_players} jogadores.")
        if len(players) > self.max_players:
            raise GameError(f"Máximo de {self.max_players} jogadores.")

        options = options or {}
        duration = int(options.get("duration", 30))
        if duration not in (20, 30, 45):
            duration = 30

        return self._deal_state(players, duration=duration, round_number=1)

    def _start_duel_question(self, state: dict[str, Any], active_pid: str) -> None:
        now = time.time()
        state["active_player_id"] = active_pid
        state["current_question"] = self._draw_question(state)
        state["timer_started_at"] = now
        state["timer_ends_at"] = now + state["duration"]

    def _is_presenter_allowed(self, state: dict[str, Any], player_id: str, is_host: bool) -> bool:
        # Never allow the player currently answering to validate their own answer
        if player_id == state.get("active_player_id"):
            return False
        # Host or any other player not currently answering can act as presenter
        player_ids = {p["id"] for p in state["players"]}
        return is_host or (player_id in player_ids)

    def handle_action(
        self,
        state: dict[str, Any],
        player_id: str,
        is_host: bool,
        action: str,
        payload: dict[str, Any],
    ) -> tuple[dict[str, Any], str]:
        st = copy.deepcopy(state)

        if action == "new_round":
            if not is_host:
                raise GameError("Apenas o Mestre pode iniciar uma nova partida.")
            return self._deal_state(st["players"], duration=st["duration"], round_number=st["round_number"] + 1), "in_progress"

        if st["phase"] == "finished":
            raise GameError("A partida já terminou.")

        # ------------------------------------------------------------------
        # PHASE 1: CHOOSE OPPONENT
        # ------------------------------------------------------------------
        if action == "choose_opponent":
            if st["phase"] != "choose_opponent":
                raise GameError("Não é hora de escolher adversário.")
            if player_id != st["leader_id"] and not is_host:
                raise GameError("Apenas o Líder ou o Apresentador pode escolher o adversário.")

            target_id = payload.get("target_player_id")
            standing = self._standing_ids(st)
            if target_id not in standing or target_id == st["leader_id"]:
                raise GameError("Escolha um adversário ainda de pé na plataforma.")

            st["challenger_id"] = target_id
            st["phase"] = "duel"
            st["last_answer_reveal"] = None
            self._start_duel_question(st, st["leader_id"])
            st["last_event"] = (
                f"⚔️ Duelo: {self._player_name(st, st['leader_id'])} vs. {self._player_name(st, target_id)}! "
                f"Começa com {self._player_name(st, st['leader_id'])}!"
            )
            return st, "in_progress"

        # ------------------------------------------------------------------
        # PHASE 2: DUEL
        # ------------------------------------------------------------------
        if st["phase"] == "duel":
            if not self._is_presenter_allowed(st, player_id, is_host):
                raise GameError("Apenas o Apresentador (quem não está respondendo) pode validar a resposta.")

            if action == "mark_correct":
                prev_q = st["current_question"]
                ans_pid = st["active_player_id"]
                next_pid = st["challenger_id"] if ans_pid == st["leader_id"] else st["leader_id"]
                st["last_answer_reveal"] = {
                    "ok": True,
                    "player_name": self._player_name(st, ans_pid),
                    "answer": prev_q["answer"] if prev_q else "",
                }
                self._start_duel_question(st, next_pid)
                st["last_event"] = (
                    f"✅ {self._player_name(st, ans_pid)} acertou ({prev_q['answer']})! "
                    f"Agora é a vez de {self._player_name(st, next_pid)}!"
                )
                return st, "in_progress"

            if action == "skip_question":
                self._start_duel_question(st, st["active_player_id"])
                st["last_event"] = f"🔄 Pergunta trocada para {self._player_name(st, st['active_player_id'])}!"
                return st, "in_progress"

            if action == "mark_fall":
                prev_q = st["current_question"]
                loser_id = st["active_player_id"]
                loser_name = self._player_name(st, loser_id)
                st["eliminated_ids"].append(loser_id)
                st["last_answer_reveal"] = {
                    "ok": False,
                    "player_name": loser_name,
                    "answer": prev_q["answer"] if prev_q else "",
                }
                st["current_question"] = None
                st["timer_started_at"] = None
                st["timer_ends_at"] = None
                st["active_player_id"] = None

                if loser_id == st["challenger_id"]:
                    # Leader won the duel! Pick mystery coin
                    st["challenger_id"] = None
                    st["coin"] = self._make_coin()
                    st["phase"] = "coin_pick"
                    st["last_event"] = (
                        f"🕳️ {loser_name} CAIU NO BURACO! (Resposta: {prev_q['answer']}). "
                        f"{self._player_name(st, st['leader_id'])} escolhe um lado da moeda!"
                    )
                    return st, "in_progress"

                # Leader fell! Challenger becomes new Leader, pot resets to 0
                new_leader_id = st["challenger_id"]
                st["leader_id"] = new_leader_id
                st["challenger_id"] = None
                st["pot"] = 0
                standing = self._standing_ids(st)
                if len(standing) <= 1:
                    st["phase"] = "final_offer"
                    st["last_event"] = (
                        f"🕳️ O Líder {loser_name} CAIU! (Resposta: {prev_q['answer']}). "
                        f"👑 {self._player_name(st, new_leader_id)} é o último de pé e vai ao Desafio Final!"
                    )
                else:
                    st["phase"] = "choose_opponent"
                    st["last_event"] = (
                        f"🕳️ O Líder {loser_name} CAIU! (Resposta: {prev_q['answer']}). "
                        f"👑 {self._player_name(st, new_leader_id)} assume a liderança!"
                    )
                return st, "in_progress"

            raise GameError(f"Ação inválida durante o duelo: {action}")

        # ------------------------------------------------------------------
        # PHASE 3: COIN PICK & COIN RESULT
        # ------------------------------------------------------------------
        if action == "pick_coin":
            if st["phase"] != "coin_pick":
                raise GameError("Não há moeda para escolher agora.")
            if player_id != st["leader_id"] and not is_host:
                raise GameError("Apenas o Líder ou o Apresentador pode escolher o lado da moeda.")
            side = payload.get("side")
            if side not in ("A", "B"):
                raise GameError("Escolha o lado A ou B.")

            coin = st["coin"]
            coin["picked"] = side
            chosen = coin[side]
            kind = chosen["kind"]
            if kind == "cash":
                st["pot"] += chosen["value"]
            elif kind == "double":
                st["pot"] = st["pot"] * 2 if st["pot"] > 0 else 20000
            elif kind == "half":
                st["pot"] = st["pot"] // 2
            elif kind == "bankrupt":
                st["pot"] = 0

            st["phase"] = "coin_result"
            st["last_event"] = (
                f"🪙 Moeda revelada: {chosen['label']}! "
                f"Prêmio acumulado de {self._player_name(st, st['leader_id'])}: {_format_brl(st['pot'])}."
            )
            return st, "in_progress"

        if action == "continue_after_coin":
            if st["phase"] != "coin_result":
                raise GameError("Ação inválida nesta fase.")
            if player_id != st["leader_id"] and not is_host:
                raise GameError("Apenas o Líder ou o Apresentador pode continuar.")

            st["coin"] = None
            standing = self._standing_ids(st)
            if len(standing) <= 1:
                st["phase"] = "final_offer"
                st["last_event"] = (
                    f"🏆 {self._player_name(st, st['leader_id'])} derrubou todos os adversários! "
                    f"Prêmio acumulado: {_format_brl(st['pot'])}. Encarar o Desafio Final ou levar metade?"
                )
            else:
                st["phase"] = "choose_opponent"
                st["last_event"] = f"👑 {self._player_name(st, st['leader_id'])}, escolha o próximo adversário!"
            return st, "in_progress"

        # ------------------------------------------------------------------
        # PHASE 4: FINAL OFFER (TAKE HALF OR PLAY FINAL CHALLENGE)
        # ------------------------------------------------------------------
        if st["phase"] == "final_offer":
            if player_id != st["leader_id"] and not is_host:
                raise GameError("Apenas o campeão ou o Apresentador pode decidir.")

            if action == "take_half":
                st["final_prize"] = st["pot"] // 2
                st["winner_id"] = st["leader_id"]
                st["phase"] = "finished"
                st["outcome"] = "took_half"
                st["last_event"] = (
                    f"💰 {self._player_name(st, st['leader_id'])} garantiu metade do prêmio: "
                    f"{_format_brl(st['final_prize'])}!"
                )
                return st, "finished"

            if action == "start_final":
                now = time.time()
                queue = [self._draw_question(st) for _ in range(st["final_total"])]
                st["final_queue"] = queue
                st["final_solved"] = 0
                st["active_player_id"] = st["leader_id"]
                st["current_question"] = queue[0]
                st["timer_started_at"] = now
                st["timer_ends_at"] = now + st["final_duration"]
                st["phase"] = "final_challenge"
                st["last_answer_reveal"] = None
                target_prize = st["pot"] * 2 if st["pot"] > 0 else 50000
                st["last_event"] = (
                    f"🔥 DESAFIO FINAL! {self._player_name(st, st['leader_id'])} tem 2 minutos para acertar "
                    f"10 perguntas e levar {_format_brl(target_prize)}!"
                )
                return st, "in_progress"

            raise GameError(f"Ação inválida na oferta final: {action}")

        # ------------------------------------------------------------------
        # PHASE 5: FINAL CHALLENGE (10 QUESTIONS IN 2 MINUTES)
        # ------------------------------------------------------------------
        if st["phase"] == "final_challenge":
            if not self._is_presenter_allowed(st, player_id, is_host):
                raise GameError("Apenas o Apresentador pode validar o Desafio Final.")

            if action == "mark_correct":
                solved_q = st["final_queue"].pop(0)
                st["final_solved"] += 1
                st["last_answer_reveal"] = {
                    "ok": True,
                    "player_name": self._player_name(st, st["leader_id"]),
                    "answer": solved_q["answer"],
                }
                if not st["final_queue"]:
                    prize = st["pot"] * 2 if st["pot"] > 0 else 50000
                    st["final_prize"] = prize
                    st["winner_id"] = st["leader_id"]
                    st["current_question"] = None
                    st["timer_started_at"] = None
                    st["timer_ends_at"] = None
                    st["active_player_id"] = None
                    st["phase"] = "finished"
                    st["outcome"] = "won_final"
                    st["last_event"] = (
                        f"🏆 {self._player_name(st, st['leader_id'])} VENCEU O DESAFIO FINAL! "
                        f"Prêmio total: {_format_brl(prize)}!"
                    )
                    return st, "finished"

                st["current_question"] = st["final_queue"][0]
                st["last_event"] = (
                    f"✅ {st['final_solved']}/{st['final_total']}! ({solved_q['answer']}) — Próxima!"
                )
                return st, "in_progress"

            if action == "pass_final_question":
                if len(st["final_queue"]) > 1:
                    skipped = st["final_queue"].pop(0)
                    st["final_queue"].append(skipped)
                    st["current_question"] = st["final_queue"][0]
                    st["last_event"] = "⏭️ Pulou! A pergunta volta no final da fila."
                return st, "in_progress"

            if action == "mark_fall":
                prev_q = st["current_question"]
                st["eliminated_ids"].append(st["leader_id"])
                st["final_prize"] = 0
                st["winner_id"] = None
                st["last_answer_reveal"] = {
                    "ok": False,
                    "player_name": self._player_name(st, st["leader_id"]),
                    "answer": prev_q["answer"] if prev_q else "",
                }
                st["current_question"] = None
                st["timer_started_at"] = None
                st["timer_ends_at"] = None
                st["active_player_id"] = None
                st["phase"] = "finished"
                st["outcome"] = "fell_final"
                st["last_event"] = (
                    f"🕳️ TEMPO ESGOTADO! {self._player_name(st, st['leader_id'])} caiu no Desafio Final "
                    f"({st['final_solved']}/{st['final_total']} acertos)!"
                )
                return st, "finished"

            raise GameError(f"Ação inválida no Desafio Final: {action}")

        raise GameError(f"Ação desconhecida: {action}")

    def get_client_state(self, state: dict[str, Any], player_id: str) -> dict[str, Any]:
        is_answering = player_id == state.get("active_player_id")
        current_q = state.get("current_question")
        public_q = None
        secret_answer = None
        if current_q:
            public_q = {
                "difficulty": current_q.get("difficulty", "medio"),
                "difficulty_label": current_q.get("difficulty_label", "Médio"),
                "category": current_q["category"],
                "question": current_q["question"],
                "masked": current_q["masked"],
            }
            if not is_answering:
                secret_answer = current_q["answer"]

        coin_view = None
        if state.get("coin"):
            if state["phase"] == "coin_result":
                coin_view = state["coin"]
            else:
                coin_view = {"A": None, "B": None, "picked": None}

        return {
            "players": state["players"],
            "round_number": state["round_number"],
            "duration": state["duration"],
            "final_duration": state["final_duration"],
            "leader_id": state["leader_id"],
            "challenger_id": state["challenger_id"],
            "active_player_id": state["active_player_id"],
            "is_answering": is_answering,
            "eliminated_ids": state["eliminated_ids"],
            "standing_ids": self._standing_ids(state),
            "pot": state["pot"],
            "final_prize": state["final_prize"],
            "phase": state["phase"],
            "tier_counts": state.get("tier_counts"),
            "current_question": public_q,
            "secret_answer": secret_answer,
            "last_answer_reveal": state["last_answer_reveal"],
            "timer_started_at": state["timer_started_at"],
            "timer_ends_at": state["timer_ends_at"],
            "server_now": time.time(),
            "coin": coin_view,
            "final_solved": state["final_solved"],
            "final_total": state["final_total"],
            "winner_id": state["winner_id"],
            "outcome": state["outcome"],
            "last_event": state["last_event"],
        }
