# MANGUE // Game Store

Plataforma web multiplayer com visual **Cyberpunk** pensada como companheiro digital para **jogos de tabuleiro e festa presenciais ou em chamada de voz** (Discord, Meet, etc.).

Construída com **FastAPI + WebSockets + SQLite** gerenciada via **Conda**, rodando em uma única porta (`8000`) pronta para ser compartilhada com amigos via **Cloudflare Tunnel** e **QR Code** integrado.

---

## Jogos Disponíveis

1. **ITO** (`2–20 jogadores`)
   - Cada jogador recebe um número secreto único de **1 a 100** (toque no card para ocultar/mostrar).
   - Apenas o **Mestre** sorteia o tema da rodada.
   - A fila de ordenação **começa vazia**: qualquer jogador pode adicionar nomes, remover ou reordenar (`▲`/`▼` ou arrastar e soltar) em tempo real.
   - O Mestre revela um por um ou todos de uma vez para conferir se a sequência ficou crescente.

2. **THE RESISTANCE** (`5–10 jogadores`)
   - Dedução social com balanceamento oficial automático (espiões, tamanhos das 5 missões e regra de **2 falhas** na 4ª missão com 7+ jogadores).
   - Fluxo completo: seleção de equipe pelo Líder rotativo, votação aberta, trilha de 5 rejeições, execução anônima das missões e placar melhor de 5.

3. **SINTONIA** (`2–20 jogadores` — estilo *Wavelength*)
   - Modos **2 Times (Time Ciano vs. Time Magenta)** ou **Cooperativo** selecionáveis no lobby.
   - Sorteia pares de conceitos opostos e mostra o alvo secreto no semicírculo apenas para o **Psíquico**.
   - Pontuação automática: **4 pts** (centro), **3 pts** (adjacentes) e **2 pts** (bordas).
   - No **Modo Tela**, a TV/monitor funciona como o tabuleiro interativo onde os times giram o ponteiro, enquanto os celulares mostram de forma limpa apenas seu time, de quem é a vez e o placar.

4. **O ARTISTA FALSO** (`3–15 jogadores`, ideal `5–10+`)
   - Todos recebem a mesma palavra secreta + categoria, exceto 1 **Artista Falso** que só recebe a categoria geral.
   - Um único `<canvas>` compartilhado onde cada jogador tem uma cor neon distinta e faz **1 único traço contínuo por vez** durante **2 voltas completas** (funciona tanto nos celulares quanto passando um dispositivo em Modo Tela na roda).
   - Ao final das 2 voltas, abre a votação para descobrir o impostor.

5. **FLIP 7** (`2–12 jogadores`)
   - Baralho oficial de 94 cartas (`0–12`, `+2..+10`, `×2`, `Congelar`, `Comprar 3`, `2ª Chance`) + **Expansão Vingança** opcional (`×3`, `Comprar 4`, `Roubar Maior`, `Sabotagem -5`, `Trocar Mão`) e meta selecionável (**200** ou **100 pts**).
   - Cálculo automático completo da pontuação (incluindo bônus de **+15** ao completar 7 números diferentes / *Flip 7*).
   - No **Modo Tela**, exibe o contador de **cartas restantes no baralho somente para as cartas de número (`0` a `12`)**.

6. **IMAGEM & AÇÃO** (`2–20 jogadores` — Mímica)
   - Modos **2 Times (Time Ciano vs. Time Magenta)** ou **Individual** e cronômetro configurável (**60s** ou **90s**) no lobby.
   - 90 cartas em 6 categorias (`Ação`, `Objeto`, `Animal`, `Personagem`, `Filme / Pop`, `Difícil`).
   - Apenas o **Mímico** vê a palavra secreta (com toque para ocultar); a **Tela** e os celulares exibem o cronômetro sincronizado ao vivo, a categoria e o placar.

7. **QUIZ DO MESTRE** (`2–30 pessoas`, contando o Mestre)
   - O **Mestre** escreve a pergunta e 4 opções e marca a certa; os outros respondem tocando em um dos **4 quadrados coloridos**.
   - Quem acerta mais rápido ganha mais: de **1000** a **500 pts**. Tempo por pergunta de **10s**, **20s** ou **30s** no lobby.

---

## Recursos Principais

- **📺 Modo Tela (TV / Monitor Compartilhado):** qualquer dispositivo pode ativar o Modo Tela no lobby para projetar a mesa ampliada (com QR Code no lobby) sem entrar como jogador e sem vazar informações secretas.
- **💾 Persistência em SQLite (`game_store.db`):** salas, jogadores, partidas e histórico de eventos são salvos a cada jogada — atualizar a página ou reiniciar o servidor não faz perder a partida.
- **🔄 Reconexão por `player_id` ou Nome:** se o `player_id` não for reconhecido (ex: abriu em outro aparelho), digitar o mesmo nome recupera automaticamente seu jogador e sua partida ativa.
- **📱 QR Code com URL do Cloudflare:** o botão **QR** na barra superior e o QR do Modo Tela detectam automaticamente a URL pública salva pelo túnel Cloudflare.
- **⚡ Auto-reload no desenvolvimento:** `scripts/start_server.ps1` reinicia o servidor automaticamente sempre que qualquer arquivo em `backend/` ou `frontend/` for alterado.

---

## 1. Instalação do Ambiente (Conda)

No PowerShell, dentro da pasta do projeto:

```powershell
conda env create -f environment.yml
```

Para atualizar o ambiente caso o `environment.yml` seja alterado:

```powershell
conda env update -f environment.yml --prune
```

---

## 2. Como Rodar Localmente

```powershell
.\scripts\start_server.ps1
```

Ou manualmente:

```powershell
conda activate game-store
uvicorn backend.main:app --host 0.0.0.0 --port 8000 --reload --reload-dir backend --reload-dir frontend
```

Acesse em **http://localhost:8000**.

---

## 3. Como Expor pela Internet (Cloudflare Tunnel)

### Instalar o `cloudflared` (Windows)
```powershell
winget install --id Cloudflare.cloudflared
```
*(Feche e abra um novo PowerShell após instalar.)*

### Modo Rápido (Quick Tunnel gratuito + QR Code automático)
Com o servidor rodando na porta `8000`, abra um segundo PowerShell e rode:

```powershell
.\scripts\start_tunnel.ps1 -Quick
```

O script gera o link `https://....trycloudflare.com`, desenha o QR Code no terminal, salva `qr_code.png` e grava `.public_url` para que o QR Code dentro do site aponte direto para o link público.

### Modo Túnel Fixo (Domínio próprio na Cloudflare)
Crie um arquivo `.env` na raiz do projeto (ignorado pelo Git):

```env
CLOUDFLARE_TUNNEL_ID=seu-tunnel-id
CLOUDFLARE_TUNNEL_TOKEN=seu-token-zero-trust
PUBLIC_URL=https://jogos.seudominio.com
```

E rode:

```powershell
.\scripts\start_tunnel.ps1
```

---

## 4. Testes Automatizados

```powershell
conda run -n game-store pytest -v
```

---

## 5. Estrutura do Projeto

```text
game-store/
├── AGENTS.md                  # Diretrizes de UX, arquitetura e contexto do projeto
├── README.md                  # Este guia
├── environment.yml            # Ambiente Conda (game-store)
├── .gitignore                 # Ignora .env, .public_url, *.db, qr_code.png, caches
├── scripts/
│   ├── start_server.ps1       # Inicia FastAPI com --reload
│   ├── start_tunnel.ps1       # Inicia Cloudflare Tunnel + QR Code
│   └── print_qr.py            # Gera QR Code ASCII, qr_code.png e .public_url
├── backend/
│   ├── main.py                # Rotas REST, WebSockets, QR e static serving
│   ├── database.py            # Engine SQLite async + migrações leves
│   ├── models.py              # Player, Room, RoomMember, Match, MatchEvent
│   ├── ws_manager.py          # Gerenciador WebSocket (hub e salas)
│   └── games/
│       ├── base.py            # Classe abstrata BaseGame
│       ├── registry.py        # Registro de jogos (GAME_REGISTRY)
│       ├── ito.py
│       ├── resistance.py
│       ├── sintonia.py
│       ├── artista_falso.py
│       └── flip7.py
├── frontend/
│   ├── index.html
│   ├── assets/                # Logo MANGUE (logo.png e logo.jpg)
│   ├── css/styles.css
│   └── js/
│       ├── app.js
│       ├── lobby.js
│       └── games/
│           ├── ito.js
│           ├── resistance.js
│           ├── sintonia.js
│           ├── artista_falso.js
│           └── flip7.js
└── tests/
    └── test_games.py          # Simulações completas, WebSockets e persistência SQLite
```
