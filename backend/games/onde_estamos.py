from __future__ import annotations

import copy
import random
import time
from typing import Any

from backend.games.base import BaseGame, GameError

LOCATIONS: list[dict[str, Any]] = [
    {"name": "Submarino", "icon": "🤿", "roles": ["Capitão", "Cozinheiro", "Operador de Sonar", "Mecânico", "Navegador", "Médico de Bordo", "Recruta"]},
    {"name": "Estação Espacial", "icon": "🛰️", "roles": ["Comandante", "Astronauta", "Engenheiro", "Cientista", "Turista Espacial", "Médico", "Piloto"]},
    {"name": "Navio Pirata", "icon": "🏴‍☠️", "roles": ["Capitão", "Imediato", "Cozinheiro", "Prisioneiro", "Canhoneiro", "Marujo", "Vigia do Mastro"]},
    {"name": "Hospital", "icon": "🏥", "roles": ["Cirurgião", "Enfermeiro", "Paciente", "Recepcionista", "Anestesista", "Visitante", "Estagiário"]},
    {"name": "Banco", "icon": "🏦", "roles": ["Gerente", "Caixa", "Segurança", "Cliente VIP", "Faxineiro", "Consultor", "Assaltante Disfarçado"]},
    {"name": "Circo", "icon": "🎪", "roles": ["Palhaço", "Malabarista", "Domador", "Trapezista", "Mágico", "Apresentador", "Vendedor de Pipoca"]},
    {"name": "Avião", "icon": "✈️", "roles": ["Piloto", "Copiloto", "Comissário", "Passageiro 1ª Classe", "Passageiro Econômica", "Mecânico", "Bebê Chorão"]},
    {"name": "Praia", "icon": "🏖️", "roles": ["Salva-vidas", "Surfista", "Vendedor de Queijo", "Turista", "Fotógrafo", "Jogador de Vôlei", "Banho de Sol"]},
    {"name": "Supermercado", "icon": "🛒", "roles": ["Caixa", "Açougueiro", "Repositor", "Gerente", "Cliente Apressado", "Segurança", "Degustador"]},
    {"name": "Cinema", "icon": "🎬", "roles": ["Projecionista", "Bilheteiro", "Vendedor de Pipoca", "Crítico de Cinema", "Casal no Fundão", "Faxineiro", "Segurança"]},
    {"name": "Restaurante", "icon": "🍽️", "roles": ["Chef", "Garçom", "Crítico Gastronômico", "Lavador de Pratos", "Sommelier", "Recepcionista", "Cliente Exigente"]},
    {"name": "Delegacia", "icon": "🚓", "roles": ["Delegado", "Detetive", "Advogado", "Suspeito", "Testemunha", "Escrivão", "Jornalista"]},
    {"name": "Castelo Medieval", "icon": "🏰", "roles": ["Rei", "Rainha", "Cavaleiro", "Bobo da Corte", "Mago", "Cozinheiro Real", "Guarda"]},
    {"name": "Cassino", "icon": "🎰", "roles": ["Crupiê", "Apostador Rico", "Segurança", "Bartender", "Gerente", "Trapaceiro", "Cantor do Lounge"]},
    {"name": "Parque de Diversões", "icon": "🎢", "roles": ["Operador da Montanha-Russa", "Mascote Fantasiado", "Vendedor de Algodão-Doce", "Criança Perdida", "Pai Cansado", "Segurança", "Fotógrafo"]},
    {"name": "Escola", "icon": "🏫", "roles": ["Diretor", "Professor", "Aluno Nota 10", "Aluno Dorminhoco", "Merendeira", "Zelador", "Inspetor"]},
    {"name": "Cruzeiro", "icon": "🚢", "roles": ["Capitão", "Bartender", "Turista Enjoado", "Músico", "Salva-vidas da Piscina", "Camareiro", "Animador"]},
    {"name": "Estúdio de TV", "icon": "📺", "roles": ["Apresentador", "Cinegrafista", "Diretor", "Maquiador", "Convidado Famoso", "Plateia", "Produtor"]},
    {"name": "Zoológico", "icon": "🦁", "roles": ["Tratador", "Veterinário", "Guia Turístico", "Fotógrafo", "Criança Curiosa", "Vendedor de Ingressos", "Biólogo"]},
    {"name": "Fazenda", "icon": "🚜", "roles": ["Fazendeiro", "Veterinário", "Tratorista", "Colhedor", "Turista da Cidade", "Cozinheiro", "Caseiro"]},
    {"name": "Hotel", "icon": "🏨", "roles": ["Recepcionista", "Mensageiro", "Hóspede VIP", "Camareira", "Gerente", "Bartender", "Segurança"]},
    {"name": "Museu", "icon": "🖼️", "roles": ["Curador", "Guia", "Segurança", "Restaurador", "Turista com Câmera", "Estudante de Arte", "Colecionador"]},
    {"name": "Carnaval", "icon": "🎭", "roles": ["Mestre-Sala", "Porta-Bandeira", "Baterista", "Folião", "Ambulante", "Fotógrafo", "Jurado"]},
    {"name": "Estádio de Futebol", "icon": "🏟️", "roles": ["Árbitro", "Goleiro", "Técnico", "Narrador", "Torcedor Fanático", "Vendedor de Amendoim", "Gandula"]},
]


class OndeEstamosGame(BaseGame):
    game_type = "onde_estamos"
    title = "ONDE ESTAMOS?"
    subtitle = "DEDUÇÃO & BLEFE • SPYFALL"
    description = (
        "Todos sabem o local secreto e têm um papel, menos o Espião! "
        "Façam perguntas rápidas para descobrir o infiltrado antes que ele adivinhe onde vocês estão."
    )
    min_players = 3
    max_players = 12

    def _build_round(
        self,
        players: list[dict[str, str]],
        round_number: int,
        duration_sec: int,
        used_locations: list[str],
    ) -> dict[str, Any]:
        available = [loc for loc in LOCATIONS if loc["name"] not in used_locations]
        if not available:
            available = list(LOCATIONS)
            used_locations = []
        chosen = random.choice(available)
        used_locations = used_locations + [chosen["name"]]

        num_spies = 2 if len(players) >= 9 else 1
        spy_ids = [p["id"] for p in random.sample(players, num_spies)]
        spy_set = set(spy_ids)

        roles_pool = list(chosen["roles"])
        random.shuffle(roles_pool)
        roles_by_player: dict[str, str] = {}
        role_idx = 0
        for p in players:
            if p["id"] in spy_set:
                roles_by_player[p["id"]] = "Espião"
            else:
                roles_by_player[p["id"]] = roles_pool[role_idx % len(roles_pool)]
                role_idx += 1

        starter = random.choice(players)

        return {
            "players": players,
            "round_number": round_number,
            "duration_sec": duration_sec,
            "started_at": time.time(),
            "phase": "playing",  # playing | voting | finished
            "location": chosen["name"],
            "location_icon": chosen["icon"],
            "all_locations": [{"name": l["name"], "icon": l["icon"]} for l in LOCATIONS],
            "spy_ids": spy_ids,
            "roles": roles_by_player,
            "starter_id": starter["id"],
            "votes": {},  # voter_id -> suspect_id
            "spy_guess": None,
            "winner": None,  # locals | spies
            "win_reason": "",
            "used_locations": used_locations,
        }

    def create_initial_state(
        self,
        players: list[dict[str, str]],
        options: dict[str, Any] | None = None,
    ) -> dict[str, Any]:
        opts = options or {}
        duration_min = int(opts.get("duration_min", 8))
        if duration_min not in (5, 8, 10):
            duration_min = 8
        return self._build_round(
            players=list(players),
            round_number=1,
            duration_sec=duration_min * 60,
            used_locations=[],
        )

    def handle_action(
        self,
        state: dict[str, Any],
        player_id: str,
        is_host: bool,
        action: str,
        payload: dict[str, Any],
    ) -> tuple[dict[str, Any], str]:
        new_state = copy.deepcopy(state)
        participant_ids = {p["id"] for p in new_state["players"]}

        if action == "start_voting":
            if new_state["phase"] != "playing":
                raise GameError("A votação só pode ser aberta durante a rodada.")
            new_state["phase"] = "voting"
            new_state["votes"] = {}
            return new_state, "in_progress"

        if action == "cast_vote":
            if new_state["phase"] != "voting":
                raise GameError("A votação não está aberta.")
            if player_id not in participant_ids:
                raise GameError("Apenas jogadores da partida podem votar.")
            suspect_id = str(payload.get("suspect_id", ""))
            if suspect_id not in participant_ids:
                raise GameError("Suspeito inválido.")
            new_state["votes"][player_id] = suspect_id
            if len(new_state["votes"]) >= len(participant_ids):
                return self._resolve_votes(new_state)
            return new_state, "in_progress"

        if action == "finish_voting":
            if new_state["phase"] != "voting":
                raise GameError("A votação não está aberta.")
            return self._resolve_votes(new_state)

        if action == "spy_guess":
            if new_state["phase"] not in ("playing", "voting"):
                raise GameError("A rodada já terminou.")
            if player_id not in new_state["spy_ids"]:
                raise GameError("Apenas o Espião pode chutar o local.")
            guess = str(payload.get("location", "")).strip()
            if not guess:
                raise GameError("Escolha um local para chutar.")
            new_state["spy_guess"] = guess
            new_state["phase"] = "finished"
            if guess.lower() == new_state["location"].lower():
                new_state["winner"] = "spies"
                new_state["win_reason"] = f"O Espião acertou o local: {new_state['location']}!"
            else:
                new_state["winner"] = "locals"
                new_state["win_reason"] = (
                    f"O Espião chutou '{guess}', mas o local era {new_state['location']}!"
                )
            return new_state, "in_progress"

        if action == "new_round":
            if not is_host:
                raise GameError("Apenas o Mestre pode iniciar uma nova rodada.")
            next_state = self._build_round(
                players=new_state["players"],
                round_number=int(new_state.get("round_number", 1)) + 1,
                duration_sec=int(new_state.get("duration_sec", 480)),
                used_locations=new_state.get("used_locations", []),
            )
            return next_state, "in_progress"

        raise GameError(f"Ação desconhecida em Onde Estamos?: {action}")

    def _resolve_votes(self, state: dict[str, Any]) -> tuple[dict[str, Any], str]:
        counts: dict[str, int] = {}
        for suspect in state["votes"].values():
            counts[suspect] = counts.get(suspect, 0) + 1

        state["phase"] = "finished"
        if not counts:
            state["winner"] = "spies"
            state["win_reason"] = "Ninguém votou — o Espião escapou!"
            return state, "in_progress"

        max_v = max(counts.values())
        top = [pid for pid, c in counts.items() if c == max_v]
        if len(top) == 1 and top[0] in state["spy_ids"]:
            state["winner"] = "locals"
            state["win_reason"] = "O Espião foi desmascarado pela votação!"
        else:
            state["winner"] = "spies"
            state["win_reason"] = "O grupo acusou a pessoa errada (ou empatou) — o Espião escapou!"
        return state, "in_progress"

    def get_client_state(self, state: dict[str, Any], player_id: str) -> dict[str, Any]:
        is_participant = any(p["id"] == player_id for p in state["players"])
        is_spy = player_id in state["spy_ids"]
        is_finished = state["phase"] == "finished"

        elapsed = max(0, int(time.time() - float(state.get("started_at", time.time()))))
        remaining_sec = max(0, int(state.get("duration_sec", 480)) - elapsed)

        return {
            "players": state["players"],
            "round_number": state["round_number"],
            "duration_sec": state["duration_sec"],
            "remaining_sec": remaining_sec,
            "phase": state["phase"],
            "starter_id": state["starter_id"],
            "all_locations": state["all_locations"],
            "is_participant": is_participant,
            "is_spy": is_spy if is_participant else False,
            "my_role": state["roles"].get(player_id) if is_participant else None,
            "location": state["location"] if (is_finished or (is_participant and not is_spy)) else None,
            "location_icon": state["location_icon"] if (is_finished or (is_participant and not is_spy)) else None,
            "votes_count": len(state["votes"]),
            "my_vote": state["votes"].get(player_id),
            "votes": state["votes"] if is_finished else {},
            "spy_ids": state["spy_ids"] if is_finished else [],
            "spy_guess": state["spy_guess"],
            "winner": state["winner"],
            "win_reason": state["win_reason"],
        }
