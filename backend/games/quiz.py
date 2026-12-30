from __future__ import annotations

import copy
import time
from typing import Any

from backend.games.base import BaseGame, GameError

NUM_OPTIONS = 4
DURATIONS = (10, 20, 30)
MAX_POINTS = 1000
MIN_POINTS = 500
MAX_QUESTION_LEN = 200
MAX_OPTION_LEN = 80


def points_for(elapsed: float, duration: float) -> int:
    """Pontos de um acerto: 1000 na hora, caindo até 500 no fim do tempo."""
    ratio = min(1.0, max(0.0, elapsed / duration))
    return round(MAX_POINTS - (MAX_POINTS - MIN_POINTS) * ratio)


class QuizGame(BaseGame):
    game_type = "quiz"
    title = "Quiz do Mestre"
    subtitle = "Perguntas e Respostas • Velocidade"
    description = (
        "O Mestre escreve a pergunta e 4 opções. Cada um responde no seu celular tocando "
        "em um dos 4 quadrados coloridos: quem acerta mais rápido ganha mais pontos!"
    )
    min_players = 2
    max_players = 30

    def create_initial_state(
        self,
        players: list[dict[str, str]],
        options: dict[str, Any] | None = None,
    ) -> dict[str, Any]:
        if not self.min_players <= len(players) <= self.max_players:
            raise GameError(f"O Quiz precisa de {self.min_players} a {self.max_players} jogadores.")
        duration = (options or {}).get("duration", 20)
        if duration not in DURATIONS:
            duration = 20
        return {
            "players": list(players),
            "duration_sec": duration,
            "phase": "writing",  # writing | question | reveal | finished
            "question_number": 1,
            "author_id": None,
            "question": "",
            "options": [],
            "correct_index": None,
            "started_at": None,
            "answers": {},  # player_id -> {choice, points}
            "scores": {p["id"]: 0 for p in players},
        }

    @staticmethod
    def _respondent_ids(state: dict[str, Any]) -> list[str]:
        # Quem escreveu a pergunta sabe a resposta, então não responde.
        return [p["id"] for p in state["players"] if p["id"] != state["author_id"]]

    @staticmethod
    def _reveal(state: dict[str, Any]) -> None:
        state["phase"] = "reveal"
        for pid, answer in state["answers"].items():
            state["scores"][pid] += answer["points"]

    @staticmethod
    def _clear_question(state: dict[str, Any]) -> None:
        state.update(
            phase="writing",
            author_id=None,
            question="",
            options=[],
            correct_index=None,
            started_at=None,
            answers={},
        )

    def handle_action(
        self,
        state: dict[str, Any],
        player_id: str,
        is_host: bool,
        action: str,
        payload: dict[str, Any],
    ) -> tuple[dict[str, Any], str]:
        s = copy.deepcopy(state)
        now = float(payload.get("received_at") or time.time())
        status = "finished" if s["phase"] == "finished" else "in_progress"

        if action == "answer":
            if s["phase"] != "question" or payload.get("question_number") != s["question_number"]:
                raise GameError("Esta pergunta já foi encerrada.")
            if player_id == s["author_id"]:
                raise GameError("Quem escreveu a pergunta não responde.")
            if player_id not in s["scores"]:
                raise GameError("Apenas jogadores da partida podem responder.")
            if player_id in s["answers"]:
                raise GameError("Você já respondeu.")
            choice = payload.get("choice")
            if type(choice) is not int or not 0 <= choice < NUM_OPTIONS:
                raise GameError("Opção inválida.")
            elapsed = now - s["started_at"]
            if elapsed > s["duration_sec"]:
                raise GameError("Tempo esgotado!")
            correct = choice == s["correct_index"]
            s["answers"][player_id] = {
                "choice": choice,
                "points": points_for(elapsed, s["duration_sec"]) if correct else 0,
            }
            if all(pid in s["answers"] for pid in self._respondent_ids(s)):
                self._reveal(s)
            return s, "in_progress"

        if action == "time_up":
            # Qualquer aparelho pode avisar; o relógio que vale é o do servidor.
            if (
                s["phase"] == "question"
                and payload.get("question_number") == s["question_number"]
                and now - s["started_at"] >= s["duration_sec"]
            ):
                self._reveal(s)
            return s, status

        if action not in ("ask", "reveal", "next_question", "finish", "restart"):
            raise GameError(f"Ação desconhecida no Quiz: {action}")
        if not is_host:
            raise GameError("Apenas o Mestre controla as perguntas.")

        if action == "ask":
            if s["phase"] != "writing":
                raise GameError("Já existe uma pergunta em andamento.")
            question = " ".join(str(payload.get("question") or "").split())
            raw_options = payload.get("options")
            if not isinstance(raw_options, list) or len(raw_options) != NUM_OPTIONS:
                raise GameError("Escreva as 4 opções.")
            options = [" ".join(str(o or "").split()) for o in raw_options]
            if not question:
                raise GameError("Escreva a pergunta.")
            if not all(options):
                raise GameError("Escreva as 4 opções.")
            if len(question) > MAX_QUESTION_LEN or any(len(o) > MAX_OPTION_LEN for o in options):
                raise GameError("Texto longo demais.")
            if len({o.lower() for o in options}) != NUM_OPTIONS:
                raise GameError("As opções precisam ser diferentes.")
            correct = payload.get("correct_index")
            if type(correct) is not int or not 0 <= correct < NUM_OPTIONS:
                raise GameError("Marque qual opção é a certa.")
            s.update(
                phase="question",
                author_id=player_id,
                question=question,
                options=options,
                correct_index=correct,
                started_at=time.time(),
                answers={},
            )
            return s, "in_progress"

        if action == "reveal":
            if s["phase"] != "question":
                raise GameError("Não há pergunta aberta.")
            self._reveal(s)
            return s, "in_progress"

        if action == "next_question":
            if s["phase"] != "reveal":
                raise GameError("Revele a resposta antes da próxima pergunta.")
            self._clear_question(s)
            s["question_number"] += 1
            return s, "in_progress"

        if action == "finish":
            if s["phase"] != "reveal":
                raise GameError("Revele a resposta antes de ver o pódio.")
            s["phase"] = "finished"
            return s, "finished"

        # restart
        if s["phase"] != "finished":
            raise GameError("O quiz ainda não terminou.")
        self._clear_question(s)
        s["question_number"] = 1
        s["scores"] = {p["id"]: 0 for p in s["players"]}
        return s, "in_progress"

    def get_client_state(self, state: dict[str, Any], player_id: str) -> dict[str, Any]:
        is_author = player_id == state["author_id"]
        revealed = state["phase"] in ("reveal", "finished")
        answers = state["answers"]
        my_answer = answers.get(player_id)

        remaining_ms = 0
        if state["phase"] == "question":
            left = state["started_at"] + state["duration_sec"] - time.time()
            remaining_ms = max(0, round(left * 1000))

        counts = [0] * NUM_OPTIONS
        for a in answers.values():
            counts[a["choice"]] += 1

        ranking = [
            {
                "id": p["id"],
                "name": p["name"],
                "score": state["scores"][p["id"]],
                "gained": answers.get(p["id"], {}).get("points", 0) if revealed else 0,
            }
            for p in state["players"]
        ]
        ranking.sort(key=lambda r: -r["score"])

        return {
            "players": state["players"],
            "phase": state["phase"],
            "question_number": state["question_number"],
            "duration_sec": state["duration_sec"],
            "remaining_ms": remaining_ms,
            "question": state["question"],
            "options": state["options"],
            "is_author": is_author,
            "author_id": state["author_id"],
            "is_participant": player_id in state["scores"],
            "my_choice": my_answer["choice"] if my_answer else None,
            "my_points": my_answer["points"] if my_answer and revealed else None,
            "answered_count": len(answers),
            "respondents_count": len(self._respondent_ids(state)),
            "correct_index": state["correct_index"] if revealed or is_author else None,
            "option_counts": counts if revealed else None,
            "ranking": ranking,
        }
