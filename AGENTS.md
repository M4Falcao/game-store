# AGENTS.md — Contexto e Diretrizes do Projeto (MANGUE // Game Store)

Este arquivo define a visão de produto, regras de design, arquitetura e padrões técnicos do repositório **MANGUE // Game Store** para orientar qualquer desenvolvimento futuro.

---

## 1. Visão do Produto e Filosofia de UX

- **O que é:** Uma aplicação web multiplayer que funciona como **companheiro digital para jogos de tabuleiro/festa jogados presencialmente na mesma mesa ou em chamada de voz** (Discord, Meet, etc.).
- **Regra de ouro de interface (Clean & Sem Atrito):**
  - **Não adicione campos de texto, chat ou inputs desnecessários** para coisas que os jogadores já falam pessoalmente ou por voz (ex: sem campo de dica no Ito, sem chat de texto, sem formulários longos).
  - **Mobile-first:** A maioria dos jogadores acessa pelo celular. Botões grandes e confortáveis para o polegar, telas limpas e foco imediato na informação essencial acima da dobra.
  - **Durante a partida ativa**, o cabeçalho da sala deve ficar **discreto/compacto** (nome do jogo pequeno, sem subtítulos longos) para maximizar o espaço útil do jogo.
  - **Privacidade na mesa:** Cartas secretas (número no Ito, papel no The Resistance) devem permitir **ocultar/mostrar com um único toque** no card inteiro.
  - **Sem paranoia de segurança entre jogadores:** É um jogo entre amigos; priorize fluidez, simplicidade e recuperação rápida de sessão em vez de anti-cheat complexo.

---

## 2. Identidade Visual

- **Estilo:** **Cyberpunk minimalista / Clean HUD** (fundo escuro `#060914`, painéis com leve glassmorphism, bordas sutis em ciano elétrico `#00f0ff`, acentos em magenta neon `#ff2e93` para The Resistance e amarelo ácido `#fcee0a` para temas/destaques).
- **Marca e Logo:** **MANGUE** — logo oficial em `frontend/assets/logo.png` (PNG transparente neon derivado de `frontend/assets/logo.jpg`).
- **Tipografia:** `Orbitron` (títulos/números), `Rajdhani` (interface), `JetBrains Mono` (status/badges).

---

## 3. Stack e Infraestrutura

- **Gerenciamento de pacotes:** **Conda** (`environment.yml`, ambiente `game-store`, Python 3.11). Sem etapa de build Node.js.
- **Backend:** **FastAPI + Uvicorn + WebSockets nativos** servindo API, WebSockets e frontend estático na **mesma porta (`8000`)**.
- **Auto-reload:** `scripts/start_server.ps1` roda o Uvicorn com `--reload --reload-dir backend --reload-dir frontend` para reiniciar automaticamente ao alterar código.
- **Banco de Dados:** **SQLite assíncrono** (`game_store.db`, via `SQLAlchemy[asyncio]` + `aiosqlite`). Todo estado de partida e eventos são persistidos a cada jogada para nunca perder uma partida no meio.
- **Acesso Externo:** **Cloudflare Tunnel (`cloudflared`)** via `scripts/start_tunnel.ps1` (lê `.env` com `CLOUDFLARE_TUNNEL_ID` / `CLOUDFLARE_TUNNEL_TOKEN` ou roda em modo `-Quick` com geração automática de QR Code via `scripts/print_qr.py`). O frontend detecta `https:` automaticamente para usar `wss://`.
- **QR Code integrado:** Endpoint `GET /api/qr?url=...` no backend + botão `QR` na barra superior do site.

---

## 4. Autenticação, Reconexão e Controle de Sala

- **Login simplificado (`POST /api/auth/login`):**
  1. Tenta reconhecer o jogador pelo `player_id` salvo no `localStorage`.
  2. **Fallback por nome:** Se o `player_id` não existir ou não for reconhecido, busca pelo `name_normalized` (lowercase sem espaços extras) no SQLite e restaura o mesmo jogador e sua partida ativa.
- **Lobby e Mestre (Host):**
  - Cada jogo tem uma sala/lobby ao vivo (`/ws/rooms/{game_type}`).
  - O primeiro jogador na sala vira **Mestre** (pode iniciar partida com todos os jogadores online no momento, transferir cargo, remover jogadores offline e encerrar partida). Se o Mestre ficar offline, qualquer jogador conectado pode clicar em **Assumir Mestre**.
- **Modo Tela (TV / Monitor Compartilhado):**
  - Qualquer usuário pode ativar **Modo Tela** (`RoomMember.is_screen = True`, ação WS `toggle_screen`) no lobby.
  - Usuários em Modo Tela **não entram como jogadores** ao iniciar a partida (não recebem número no Ito nem papel/voto no The Resistance).
  - Exibem uma interface ampliada voltada para TV/projeção: QR Code no lobby, tema + fila gigante no Ito (sem carta secreta), e placar/votações/missões no The Resistance (sem papel secreto).

---

## 5. Estrutura de Pastas

```text
game-store/
├── AGENTS.md                  # Este arquivo de contexto e diretrizes
├── README.md                  # Guia de instalação, uso e Cloudflare Tunnel
├── environment.yml            # Ambiente Conda (game-store)
├── .env                       # Credenciais locais Cloudflare (ignorado no Git)
├── game_store.db              # Banco SQLite persistente (ignorado no Git)
├── scripts/
│   ├── start_server.ps1       # Sobe FastAPI com --reload no Conda
│   ├── start_tunnel.ps1       # Sobe Cloudflare Tunnel + QR Code no terminal
│   └── print_qr.py            # Gera QR Code ASCII + qr_code.png
├── backend/
│   ├── main.py                # Rotas REST, WebSockets, QR e static serving
│   ├── database.py            # Engine SQLite async + init_db()
│   ├── models.py              # Player, Room, RoomMember, Match, MatchEvent
│   ├── ws_manager.py          # Gerenciador de conexões WebSocket (hub e salas)
│   └── games/
│       ├── base.py            # Classe abstrata BaseGame e GameError
│       ├── registry.py        # Registro central de jogos (GAME_REGISTRY)
│       ├── ito.py             # Motor do jogo Ito
│       └── resistance.py      # Motor do jogo The Resistance
├── frontend/
│   ├── index.html             # SPA (Login, Hub, Sala + Modal QR)
│   ├── assets/                # logo.png (neon) e logo.jpg (original)
│   ├── css/styles.css         # Design system Cyberpunk clean
│   └── js/
│       ├── app.js             # Sessão, Hub, WebSocket e roteamento
│       ├── lobby.js           # Tela de espera e controles do Mestre
│       └── games/
│           ├── ito.js         # UI do Ito
│           └── resistance.js  # UI do The Resistance
└── tests/
    └── test_games.py          # Testes unitários, WebSocket e persistência SQLite
```

---

## 6. Regras Específicas dos Jogos Implementados

### Ito (`backend/games/ito.py` + `frontend/js/games/ito.js`)
- `2–20` jogadores; cada um recebe um número único de `1 a 100`.
- **Fila começa vazia (`ordered_ids = []`)** e todos os jogadores começam como pílulas clicáveis fora da fila (`unplaced_ids`).
- **Qualquer jogador** pode adicionar nomes à fila, remover ou reordenar (`▲`/`▼` ou drag-and-drop) em tempo real.
- **Apenas o Mestre** pode sortear um novo tema (`change_theme`), revelar os números (`reveal_next` / `reveal_all`) e iniciar `new_round`.
- **Sem campo de dica** e **sem campo de digitar tema** (discussão é presencial/por voz).

### The Resistance (`backend/games/resistance.py` + `frontend/js/games/resistance.js`)
- `5–10` jogadores com balanceamento oficial automático (quantidade de espiões, tamanho das 5 missões e regra de **2 falhas** na 4ª missão com 7+ jogadores).
- Espiões veem os aliados espiões; Resistência vê apenas seu papel e a contagem de espiões.
- Fluxo completo: seleção de equipe pelo Líder rotativo → votação aberta de aprovação → trilha de 5 rejeições → execução anônima da missão (Resistência só pode votar Sucesso) → placar melhor de 5.

### Sintonia (`backend/games/sintonia.py` + `frontend/js/games/sintonia.js`)
- `2–20` jogadores em modo **2 Times (Time Ciano vs. Time Magenta)** ou **Cooperativo** (selecionável pelo Mestre no lobby).
- A cada rodada, sorteia um par de conceitos opostos e um alvo secreto (`10..90`) visível **apenas para o Psíquico** na fase `psychic_peek` (com toque para ocultar).
- Pontuação no semicírculo: **4 pts** (centro `±4`), **3 pts** (adjacentes `±11`), **2 pts** (bordas `±18`), **0 pts** fora.
- **Papel da Tela vs. Celulares:** O dispositivo em **Modo Tela** é o tabuleiro interativo onde os times giram o ponteiro no semicírculo SVG, travam e revelam o resultado. Os celulares dos demais jogadores mostram de forma limpa apenas seu time, de quem é a vez e o placar (se não houver Tela na sala, o dial é liberado nos celulares como fallback).

### O Artista Falso (`backend/games/artista_falso.py` + `frontend/js/games/artista_falso.js`)
- `3–15` jogadores (ideal `5–10+`): todos recebem a mesma palavra secreta + categoria, exceto 1 **Artista Falso** que só recebe a categoria geral.
- Um único `<canvas>` compartilhado (`1000×650`) onde cada jogador tem uma cor distinta e faz **1 único traço contínuo sem tirar o dedo**, por **2 voltas completas**.
- Funciona tanto desenhando cada um no seu celular na sua vez quanto passando um dispositivo em **Modo Tela** na roda. Ao final das 2 voltas, abre a votação para descobrir o impostor.

### Flip 7 (`backend/games/flip7.py` + `frontend/js/games/flip7.js`)
- `2–12` jogadores, baralho oficial de 94 cartas (números `0–12`, modificadores `+2..+10` e `×2`, ações `Congelar`, `Comprar 3`, `2ª Chance`) + **Expansão Vingança** opcional (`×3`, `Comprar 4`, `Roubar Maior`, `Sabotagem -5`, `Trocar Mão`) e meta selecionável (`200` ou `100` pts) no lobby.
- Cálculo automático completo da pontuação (incluindo `+15` de bônus ao completar 7 números diferentes / Flip 7).
- No **Modo Tela**, exibe o painel de **cartas restantes no baralho somente para as cartas de número (`0` a `12`)**, sem revelar quantas cartas de ação/modificador restam.

### Imagem & Ação (`backend/games/imagem_acao.py` + `frontend/js/games/imagem_acao.js`)
- `2–20` jogadores em modo **2 Times (Time Ciano vs. Time Magenta)** ou **Individual**, com cronômetro configurável (`60s` ou `90s`) no lobby.
- Baralho com 90 cartas de mímica em 6 categorias (`Ação`, `Objeto`, `Animal`, `Personagem`, `Filme / Pop`, `Difícil`).
- Apenas o **Mímico** vê a palavra secreta (com toque para ocultar) e controla o início do cronômetro sincronizado; o **Modo Tela** exibe o placar, a categoria e o cronômetro gigante sem vazar a palavra até o fim do turno.

### Quiz do Mestre (`backend/games/quiz.py` + `frontend/js/games/quiz.js`)
- `2–30` pessoas (contando o Mestre) e tempo por pergunta de `10s`, `20s` ou `30s`, escolhido no lobby.
- **Apenas o Mestre** escreve a pergunta e as 4 opções e marca a certa (é o único jogo em que digitar faz parte da regra). Quem escreveu não responde aquela pergunta.
- Cada jogador responde uma única vez tocando em um dos 4 quadrados coloridos. Acerto vale de `1000` (na hora) a `500` pontos (no fim do tempo); erro vale `0`.
- Vale a hora em que a resposta chega ao servidor. A resposta certa só vai para os celulares e para o **Modo Tela** na revelação, que ocorre quando todos respondem, o tempo acaba ou o Mestre revela.

---

## 7. Como Adicionar um Novo Jogo

1. Criar `backend/games/<novo_jogo>.py` herdando de `BaseGame` (`create_initial_state`, `handle_action`, `get_client_state`).
2. Registrar a instância em `GAME_REGISTRY` dentro de `backend/games/registry.py`.
3. Criar `frontend/js/games/<novo_jogo>.js` seguindo o padrão visual clean/mobile-first (sem campos de texto desnecessários, carta secreta clicável se houver segredo).
4. Importar o script em `frontend/index.html` e adicionar o `else if` em `renderRoom()` no `frontend/js/app.js`.
5. Adicionar testes em `tests/test_games.py` e rodar:
   ```powershell
   C:\Users\teo-s\.conda\envs\game-store\python.exe -m pytest -v
   ```
