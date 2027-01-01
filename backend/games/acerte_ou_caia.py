import copy
import random
import time
from typing import Any

from backend.games.base import BaseGame, GameError

# (category, question, answer)
QUESTION_BANK: list[tuple[str, str, str]] = [
    # Geografia & Brasil
    ("Geografia", "Qual é a capital da Austrália?", "CAMBERRA"),
    ("Geografia", "Qual é o maior deserto quente do mundo?", "SAARA"),
    ("Geografia", "Em qual país fica a cidade de Machu Picchu?", "PERU"),
    ("Geografia", "Qual rio corta a cidade de Londres?", "TAMISA"),
    ("Geografia", "Qual é o menor país do mundo em área?", "VATICANO"),
    ("Geografia", "Qual oceano banha a costa leste do Brasil?", "ATLANTICO"),
    ("Geografia", "Qual é a capital do Canadá?", "OTTAWA"),
    ("Geografia", "Qual cordilheira atravessa a América do Sul?", "ANDES"),
    ("Geografia", "Em qual continente fica o Egito?", "AFRICA"),
    ("Geografia", "Qual é a capital do Japão?", "TOQUIO"),
    ("Geografia", "Qual país tem o formato parecido com uma bota?", "ITALIA"),
    ("Geografia", "Qual é o maior país do mundo em extensão territorial?", "RUSSIA"),
    ("Geografia", "Qual é a capital da Argentina?", "BUENOS AIRES"),
    ("Geografia", "Qual estado brasileiro tem Salvador como capital?", "BAHIA"),
    ("Geografia", "Qual é o rio mais extenso do Brasil?", "AMAZONAS"),
    ("Brasil", "Qual cidade brasileira é conhecida como Cidade Maravilhosa?", "RIO DE JANEIRO"),
    ("Brasil", "Qual estado brasileiro é famoso pelo pão de queijo?", "MINAS GERAIS"),
    ("Brasil", "Em qual cidade fica o Parque Ibirapuera?", "SAO PAULO"),
    ("Brasil", "Qual bioma brasileiro é famoso por suas planícies alagadas?", "PANTANAL"),
    ("Brasil", "Qual é a moeda oficial do Brasil?", "REAL"),
    ("Brasil", "Qual fruta é a base da bebida tradicional amazônica açaí?", "ACAI"),
    ("Brasil", "Em qual estado fica a praia de Porto de Galinhas?", "PERNAMBUCO"),
    ("Brasil", "Qual arquipélago brasileiro é famoso por suas praias preservadas?", "FERNANDO DE NORONHA"),
    ("Brasil", "Qual prato típico brasileiro leva feijão preto e carne de porco?", "FEIJOADA"),
    ("Brasil", "Qual festa popular brasileira acontece em junho?", "FESTA JUNINA"),
    # Ciência & Natureza
    ("Ciência", "Qual é o planeta mais próximo do Sol?", "MERCURIO"),
    ("Ciência", "Qual gás os humanos precisam respirar para viver?", "OXIGENIO"),
    ("Ciência", "Qual é o maior órgão do corpo humano?", "PELE"),
    ("Ciência", "Qual planeta é conhecido como o Planeta Vermelho?", "MARTE"),
    ("Ciência", "Qual é o metal líquido à temperatura ambiente?", "MERCURIO"),
    ("Ciência", "Qual estrela fica no centro do Sistema Solar?", "SOL"),
    ("Ciência", "Quantos ossos tem aproximadamente o corpo humano adulto? (por extenso: duzentos e ...)", "SEIS"),
    ("Ciência", "Qual planeta do Sistema Solar é famoso por seus anéis?", "SATURNO"),
    ("Ciência", "Qual elemento químico tem símbolo Au?", "OURO"),
    ("Ciência", "Qual processo as plantas usam para produzir alimento com luz solar?", "FOTOSSINTESE"),
    ("Ciência", "Qual órgão do corpo humano bombeia o sangue?", "CORACAO"),
    ("Ciência", "Qual é o maior planeta do Sistema Solar?", "JUPITER"),
    ("Ciência", "Qual elemento químico tem símbolo Fe?", "FERRO"),
    ("Ciência", "Qual vitamina é famosa por estar presente na laranja?", "VITAMINA C"),
    ("Ciência", "Qual é o satélite natural da Terra?", "LUA"),
    ("Natureza", "Qual é o animal terrestre mais rápido do mundo?", "GUEPARDO"),
    ("Natureza", "Qual mamífero marinho é o maior animal do planeta?", "BALEIA AZUL"),
    ("Natureza", "Qual ave não voa e vive principalmente na Antártida?", "PINGUIM"),
    ("Natureza", "Qual animal é famoso por carregar o filhote numa bolsa?", "CANGURU"),
    ("Natureza", "Qual inseto produz mel?", "ABELHA"),
    ("Natureza", "Qual réptil é famoso por mudar de cor para se camuflar?", "CAMALEAO"),
    ("Natureza", "Qual animal tem o pescoço mais longo do mundo?", "GIRAFA"),
    ("Natureza", "Qual felino é conhecido como o Rei da Selva?", "LEAO"),
    ("Natureza", "Qual animal marinho tem oito tentáculos?", "POLVO"),
    ("Natureza", "Qual ave noturna é símbolo da sabedoria?", "CORUJA"),
    # História
    ("História", "Em qual país foram construídas as pirâmides de Gizé?", "EGITO"),
    ("História", "Quem proclamou a Independência do Brasil em 1822?", "DOM PEDRO"),
    ("História", "Qual navegador português chegou ao Brasil em 1500?", "CABRAL"),
    ("História", "Qual muro famoso caiu em Berlim em 1989?", "MURO DE BERLIM"),
    ("História", "Qual civilização antiga construiu o Coliseu?", "ROMANOS"),
    ("História", "Qual foi o primeiro presidente civil eleito do Brasil após a ditadura? (sobrenome)", "SARNEY"),
    ("História", "Qual cientista formulou a Teoria da Relatividade?", "EINSTEIN"),
    ("História", "Qual pintor italiano pintou a Mona Lisa?", "DA VINCI"),
    ("História", "Qual navegador liderou a primeira viagem de volta ao mundo? (sobrenome)", "MAGALHAES"),
    ("História", "Qual inventor brasileiro é considerado o pai da aviação?", "SANTOS DUMONT"),
    ("História", "Qual rainha egípcia ficou famosa na Antiguidade?", "CLEOPATRA"),
    ("História", "Qual filósofo grego foi mestre de Platão?", "SOCRATES"),
    ("História", "Qual embarcação famosa afundou em 1912 após bater em um iceberg?", "TITANIC"),
    ("História", "Qual astronauta foi o primeiro humano a pisar na Lua? (sobrenome)", "ARMSTRONG"),
    ("História", "Qual documento assinado em 1888 aboliu a escravidão no Brasil?", "LEI AUREA"),
    # Cultura Pop, Cinema & TV
    ("Cinema", "Qual bruxo famoso estuda na escola de Hogwarts?", "HARRY POTTER"),
    ("Cinema", "Qual filme da Pixar tem os brinquedos Woody e Buzz?", "TOY STORY"),
    ("Cinema", "Qual ogro verde vive em um pântano no cinema?", "SHREK"),
    ("Cinema", "Qual herói da Marvel usa um escudo com estrela?", "CAPITAO AMERICA"),
    ("Cinema", "Qual vilão de Star Wars respira pesado com uma máscara preta?", "DARTH VADER"),
    ("Cinema", "Qual filme de dinossauros foi dirigido por Steven Spielberg?", "JURASSIC PARK"),
    ("Cinema", "Qual peixe-palhaço se perde no oceano em um filme da Pixar?", "NEMO"),
    ("Cinema", "Qual princesa da Disney canta 'Livre Estou'?", "ELSA"),
    ("Cinema", "Qual herói da DC protege a cidade de Gotham?", "BATMAN"),
    ("Cinema", "Qual ratinho cozinheiro é protagonista de um filme da Pixar?", "REMY"),
    ("Cultura Pop", "Qual encanador dos videogames usa boné vermelho?", "MARIO"),
    ("Cultura Pop", "Qual Pokémon amarelo dá choques elétricos?", "PIKACHU"),
    ("Cultura Pop", "Qual esponja amarela mora num abacaxi no fundo do mar?", "BOB ESPONJA"),
    ("Cultura Pop", "Qual família amarela vive na cidade de Springfield?", "SIMPSONS"),
    ("Cultura Pop", "Qual jogo de blocos permite construir mundos inteiros?", "MINECRAFT"),
    ("Cultura Pop", "Qual personagem de Mauricio de Sousa tem um coelhinho azul?", "MONICA"),
    ("Cultura Pop", "Qual rede social é famosa pelos vídeos curtos verticais?", "TIKTOK"),
    ("Cultura Pop", "Qual série espanhola da Netflix usa macacões vermelhos e máscaras de Dalí?", "LA CASA DE PAPEL"),
    ("Cultura Pop", "Qual jogo de tabuleiro famoso envolve comprar propriedades e construir hotéis?", "BANCO IMOBILIARIO"),
    ("Cultura Pop", "Qual herói da Marvel solta teias pelos pulsos?", "HOMEM ARANHA"),
    # Música
    ("Música", "Qual cantor brasileiro é conhecido como o Rei da Música?", "ROBERTO CARLOS"),
    ("Música", "Qual banda britânica tinha John Lennon e Paul McCartney?", "BEATLES"),
    ("Música", "Qual cantor americano é conhecido como o Rei do Pop?", "MICHAEL JACKSON"),
    ("Música", "Qual instrumento de cordas é o símbolo do rock?", "GUITARRA"),
    ("Música", "Qual cantora brasileira canta 'Show das Poderosas'?", "ANITTA"),
    ("Música", "Qual banda de rock tinha Freddie Mercury como vocalista?", "QUEEN"),
    ("Música", "Qual ritmo musical nasceu no Rio de Janeiro e domina o Carnaval?", "SAMBA"),
    ("Música", "Qual instrumento de teclas pretas e brancas tem 88 teclas?", "PIANO"),
    ("Música", "Qual cantora baiana puxa trios elétricos cantando 'Sorte Grande'?", "IVETE SANGALO"),
    ("Música", "Qual instrumento de percussão redondo tem platinelas ao redor?", "PANDEIRO"),
    # Esportes
    ("Esportes", "Qual jogador brasileiro é conhecido como o Rei do Futebol?", "PELE"),
    ("Esportes", "Quantos jogadores de cada time entram em campo no futebol? (por extenso)", "ONZE"),
    ("Esportes", "Qual piloto brasileiro foi tricampeão de Fórmula 1?", "SENNA"),
    ("Esportes", "Em qual esporte se usa raquete e peteca?", "BADMINTON"),
    ("Esportes", "Qual país sediou a Copa do Mundo de 2014?", "BRASIL"),
    ("Esportes", "Qual esporte Michael Jordan revolucionou?", "BASQUETE"),
    ("Esportes", "Qual arte marcial japonesa usa quimono e faixas coloridas e está nas Olimpíadas?", "JUDO"),
    ("Esportes", "Qual tenista brasileiro foi tricampeão de Roland Garros?", "GUGA"),
    ("Esportes", "Em qual esporte o objetivo é derrubar dez pinos com uma bola pesada?", "BOLICHE"),
    ("Esportes", "Qual jogadora brasileira foi eleita melhor do mundo seis vezes no futebol?", "MARTA"),
    # Cotidiano & Variedades
    ("Cotidiano", "Qual bebida quente é feita a partir de grãos torrados e moídos?", "CAFE"),
    ("Cotidiano", "Qual objeto usamos na cabeça para nos proteger da chuva?", "GUARDA CHUVA"),
    ("Cotidiano", "Qual fruta amarela tem casca que se descasca facilmente?", "BANANA"),
    ("Cotidiano", "Qual cor resulta da mistura de azul com amarelo?", "VERDE"),
    ("Cotidiano", "Qual doce brasileiro é feito de leite condensado, manteiga e chocolate?", "BRIGADEIRO"),
    ("Cotidiano", "Qual mês do ano tem 28 ou 29 dias?", "FEVEREIRO"),
    ("Cotidiano", "Qual objeto aponta sempre para o norte magnético?", "BUSSOLA"),
    ("Cotidiano", "Qual alimento italiano redondo leva massa, molho de tomate e queijo?", "PIZZA"),
    ("Cotidiano", "Qual peça do xadrez se move em formato de L?", "CAVALO"),
    ("Cotidiano", "Qual estrela da manhã é na verdade o planeta mais brilhante no céu?", "VENUS"),
    ("Cotidiano", "Qual eletrodoméstico esquenta comida usando ondas eletromagnéticas?", "MICRO ONDAS"),
    ("Cotidiano", "Qual fruta vermelha tem sementes do lado de fora?", "MORANGO"),
    ("Cotidiano", "Qual estação do ano sucede o inverno?", "PRIMAVERA"),
    ("Cotidiano", "Qual cor resulta da mistura de vermelho com branco?", "ROSA"),
    ("Cotidiano", "Qual tempero branco vem da água do mar?", "SAL"),
]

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


def _mask_answer(answer: str) -> str:
    """Create a TV-style masked hint showing ~35-45% of letters, preserving spaces."""
    chars = list(answer.upper())
    letter_indices = [i for i, ch in enumerate(chars) if ch.isalnum()]
    if not letter_indices:
        return answer.upper()

    reveal_count = max(1, min(len(letter_indices) - 1, round(len(letter_indices) * 0.4)))
    revealed = set(random.sample(letter_indices, reveal_count))
    return "".join(ch if (not ch.isalnum() or i in revealed) else "_" for i, ch in enumerate(chars))


def _make_question_obj(raw: tuple[str, str, str]) -> dict[str, Any]:
    cat, prompt, answer = raw
    return {
        "category": cat,
        "question": prompt,
        "answer": answer.upper(),
        "masked": _mask_answer(answer),
    }


def _format_brl(amount: int) -> str:
    return f"R$ {amount:,}".replace(",", ".")


class AcerteOuCaiaGame(BaseGame):
    game_type = "acerte_ou_caia"
    title = "ACERTE OU CAIA!"
    subtitle = "GAME SHOW // DUELOS & ALÇAPÃO"
    description = (
        "Duelos de perguntas com letras reveladas e cronômetro de 30s! "
        "Sem vidas extras: quem errar cai no buraco. O apresentador valida as respostas faladas."
    )
    min_players = 2
    max_players = 12
    accent_color = "#ff9f1c"

    def _fresh_deck(self) -> list[dict[str, Any]]:
        items = list(QUESTION_BANK)
        random.shuffle(items)
        return [_make_question_obj(q) for q in items]

    def _draw_question(self, state: dict[str, Any]) -> dict[str, Any]:
        if not state["question_deck"]:
            state["question_deck"] = self._fresh_deck()
        return state["question_deck"].pop()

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
            "question_deck": self._fresh_deck(),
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
