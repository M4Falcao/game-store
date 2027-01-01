window.LobbyView = {
  render(container, data, send) {
    const { room, you } = data;
    const game = room.game;
    const activeOnlinePlayers = room.members.filter((m) => m.is_connected && !m.is_screen);
    const onlineScreens = room.members.filter((m) => m.is_connected && m.is_screen);
    const canStart =
      you.is_host &&
      activeOnlinePlayers.length >= game.min_players &&
      activeOnlinePlayers.length <= game.max_players;

    const accentClass = game.game_type === "resistance" ? "accent-pink" : "";

    const membersHtml = room.members
      .map((m) => {
        const isMe = m.id === you.player_id;
        const badges = [];
        if (m.is_screen) badges.push('<span class="badge badge-cyan">📺 Tela</span>');
        if (m.is_host) badges.push('<span class="badge badge-yellow">★ Mestre</span>');
        if (isMe) badges.push('<span class="badge badge-green">Você</span>');
        if (!m.is_connected) badges.push('<span class="badge badge-red">Offline</span>');

        let hostControls = "";
        if (you.is_host && !isMe) {
          hostControls = `
            <div class="player-row-actions">
              <button class="btn btn-ghost btn-icon" data-transfer="${m.id}" title="Passar cargo de Mestre">★</button>
              <button class="btn btn-danger btn-icon" data-kick="${m.id}" title="Remover da sala">✕</button>
            </div>
          `;
        }

        return `
          <li class="player-row">
            <div class="player-row-left">
              <span class="status-dot ${m.is_connected ? "online" : "offline"}"></span>
              <span class="player-avatar">${window.escapeHtml(m.avatar || "🦊")}</span>
              <span class="player-name">${window.escapeHtml(m.name)}</span>
              ${badges.join(" ")}
            </div>
            ${hostControls}
          </li>
        `;
      })
      .join("");

    let startHint = "";
    if (!you.is_host) {
      startHint = `<p class="text-muted mono" style="margin-top:10px;font-size:0.8rem;">Aguardando o Mestre iniciar...</p>`;
    } else if (activeOnlinePlayers.length < game.min_players) {
      startHint = `<p class="text-yellow mono" style="margin-top:10px;font-size:0.8rem;">Mínimo: ${game.min_players} jogadores (faltam ${game.min_players - activeOnlinePlayers.length}).</p>`;
    } else if (activeOnlinePlayers.length > game.max_players) {
      startHint = `<p class="text-red mono" style="margin-top:10px;font-size:0.8rem;">Máximo: ${game.max_players} jogadores.</p>`;
    }

    const shareUrl = window.getShareUrl ? window.getShareUrl() : window.location.origin;
    const rightTopHtml = you.is_screen
      ? `
        <div class="screen-lobby-qr">
          <span class="eyebrow mono">📺 MODO TELA ATIVO — ESCANEIE PARA ENTRAR</span>
          <img src="/api/qr?url=${encodeURIComponent(shareUrl)}" alt="QR Code" />
          <p class="mono text-cyan" style="font-size:0.78rem;word-break:break-all;">${window.escapeHtml(shareUrl)}</p>
        </div>
      `
      : `
        <div>
          <span class="eyebrow mono">SOBRE O JOGO</span>
          <p class="text-muted" style="margin-top:8px;">${window.escapeHtml(game.description)}</p>
        </div>
      `;

    if (window._flip7Expansion === undefined) window._flip7Expansion = true;
    if (window._flip7Target === undefined) window._flip7Target = 200;

    const flip7OptionsSelector =
      you.is_host && game.game_type === "flip7"
        ? `
          <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-bottom:8px;">
            <button type="button" class="btn ${!window._flip7Expansion ? "btn-primary" : "btn-ghost"} btn-sm" data-f7-exp="false">CLÁSSICO</button>
            <button type="button" class="btn ${window._flip7Expansion ? "btn-pink" : "btn-ghost"} btn-sm" data-f7-exp="true">+ EXPANSÃO VINGANÇA</button>
          </div>
          <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-bottom:10px;">
            <button type="button" class="btn ${window._flip7Target === 200 ? "btn-primary" : "btn-ghost"} btn-sm" data-f7-target="200">META 200 PTS</button>
            <button type="button" class="btn ${window._flip7Target === 100 ? "btn-primary" : "btn-ghost"} btn-sm" data-f7-target="100">RÁPIDO 100 PTS</button>
          </div>
        `
        : "";

    if (window._iaMode === undefined) window._iaMode = "teams";
    if (window._iaDuration === undefined) window._iaDuration = 60;
    if (window._iaTarget === undefined) window._iaTarget = 10;

    const imagemAcaoOptionsSelector =
      you.is_host && game.game_type === "imagem_acao"
        ? `
          <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-bottom:8px;">
            <button type="button" class="btn ${window._iaMode === "teams" ? "btn-primary" : "btn-ghost"} btn-sm" data-ia-mode="teams">2 TIMES</button>
            <button type="button" class="btn ${window._iaMode === "individual" ? "btn-primary" : "btn-ghost"} btn-sm" data-ia-mode="individual">INDIVIDUAL</button>
          </div>
          <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-bottom:10px;">
            <button type="button" class="btn ${window._iaDuration === 60 ? "btn-primary" : "btn-ghost"} btn-sm" data-ia-dur="60">60 SEG</button>
            <button type="button" class="btn ${window._iaDuration === 90 ? "btn-primary" : "btn-ghost"} btn-sm" data-ia-dur="90">90 SEG</button>
          </div>
        `
        : "";

    const sintoniaModeSelector =
      you.is_host && game.game_type === "sintonia"
        ? `
          <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-bottom:10px;">
            <button type="button" class="btn ${window._sintoniaLobbyMode !== "coop" ? "btn-primary" : "btn-ghost"} btn-sm" data-sin-mode="teams">2 TIMES</button>
            <button type="button" class="btn ${window._sintoniaLobbyMode === "coop" ? "btn-primary" : "btn-ghost"} btn-sm" data-sin-mode="coop">COOPERATIVO</button>
          </div>
        `
        : "";

    if (window._hanabiRainbow === undefined) window._hanabiRainbow = false;
    const hanabiOptionsSelector =
      you.is_host && game.game_type === "hanabi"
        ? `
          <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-bottom:10px;">
            <button type="button" class="btn ${!window._hanabiRainbow ? "btn-primary" : "btn-ghost"} btn-sm" data-hanabi-rainbow="false">5 CORES (25 PTS)</button>
            <button type="button" class="btn ${window._hanabiRainbow ? "btn-purple" : "btn-ghost"} btn-sm" data-hanabi-rainbow="true">+ 6ª COR (30 PTS)</button>
          </div>
        `
        : "";

    if (window._aocDuration === undefined) window._aocDuration = 30;
    const aocOptionsSelector =
      you.is_host && game.game_type === "acerte_ou_caia"
        ? `
          <div style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:8px;margin-bottom:10px;">
            <button type="button" class="btn ${window._aocDuration === 20 ? "btn-yellow" : "btn-ghost"} btn-sm" data-aoc-dur="20">20 SEG</button>
            <button type="button" class="btn ${window._aocDuration === 30 ? "btn-yellow" : "btn-ghost"} btn-sm" data-aoc-dur="30">30 SEG</button>
            <button type="button" class="btn ${window._aocDuration === 45 ? "btn-yellow" : "btn-ghost"} btn-sm" data-aoc-dur="45">45 SEG</button>
          </div>
        `
        : "";

    container.innerHTML = `
      <div class="lobby-grid">
        <div class="cyber-panel ${accentClass}">
          <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;">
            <span class="eyebrow mono" style="margin:0;">
              JOGADORES (${activeOnlinePlayers.length})${onlineScreens.length ? ` • TELAS (${onlineScreens.length})` : ""}
            </span>
            <span class="badge badge-cyan mono">${game.min_players}–${game.max_players} jog.</span>
          </div>

          <ul class="player-list">
            ${membersHtml || '<li class="text-muted">Nenhum jogador conectado.</li>'}
          </ul>

          <div style="margin-top:14px;display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;">
            <button id="btn-toggle-screen" class="btn ${you.is_screen ? "btn-primary" : "btn-ghost"} btn-sm btn-block">
              ${you.is_screen ? "📺 MODO TELA ATIVO (CLIQUE P/ JOGAR)" : "📺 ENTRAR COMO TELA (TV / MONITOR)"}
            </button>
          </div>
        </div>

        <div class="cyber-panel ${accentClass}" style="display:flex;flex-direction:column;justify-content:space-between;gap:16px;">
          ${rightTopHtml}

          <div>
            ${sintoniaModeSelector}
            ${flip7OptionsSelector}
            ${imagemAcaoOptionsSelector}
            ${hanabiOptionsSelector}
            ${aocOptionsSelector}
            ${
              you.is_host
                ? `<button id="btn-start-match" class="btn ${
                    game.game_type === "resistance" ? "btn-pink" : "btn-primary"
                  } btn-lg btn-block" ${canStart ? "" : "disabled"}>
                    INICIAR PARTIDA (${activeOnlinePlayers.length}) ▸
                  </button>`
                : `<div class="queue-empty mono" style="padding:14px;">Aguardando o Mestre</div>`
            }
            ${startHint}
          </div>
        </div>
      </div>
    `;

    container.querySelectorAll("[data-sin-mode]").forEach((btn) => {
      btn.addEventListener("click", () => {
        window._sintoniaLobbyMode = btn.dataset.sinMode;
        this.render(container, data, send);
      });
    });

    container.querySelectorAll("[data-f7-exp]").forEach((btn) => {
      btn.addEventListener("click", () => {
        window._flip7Expansion = btn.dataset.f7Exp === "true";
        this.render(container, data, send);
      });
    });

    container.querySelectorAll("[data-f7-target]").forEach((btn) => {
      btn.addEventListener("click", () => {
        window._flip7Target = Number(btn.dataset.f7Target);
        this.render(container, data, send);
      });
    });

    container.querySelectorAll("[data-ia-mode]").forEach((btn) => {
      btn.addEventListener("click", () => {
        window._iaMode = btn.dataset.iaMode;
        this.render(container, data, send);
      });
    });

    container.querySelectorAll("[data-ia-dur]").forEach((btn) => {
      btn.addEventListener("click", () => {
        window._iaDuration = Number(btn.dataset.iaDur);
        this.render(container, data, send);
      });
    });

    container.querySelectorAll("[data-hanabi-rainbow]").forEach((btn) => {
      btn.addEventListener("click", () => {
        window._hanabiRainbow = btn.dataset.hanabiRainbow === "true";
        this.render(container, data, send);
      });
    });

    container.querySelectorAll("[data-aoc-dur]").forEach((btn) => {
      btn.addEventListener("click", () => {
        window._aocDuration = Number(btn.dataset.aocDur);
        this.render(container, data, send);
      });
    });

    container.querySelector("#btn-toggle-screen")?.addEventListener("click", () => {
      send({ type: "toggle_screen" });
    });

    container.querySelector("#btn-start-match")?.addEventListener("click", () => {
      let options = {};
      if (game.game_type === "sintonia") {
        options = { mode: window._sintoniaLobbyMode || "teams" };
      } else if (game.game_type === "flip7") {
        options = {
          expansion: window._flip7Expansion,
          target_score: window._flip7Target,
        };
      } else if (game.game_type === "imagem_acao") {
        options = {
          mode: window._iaMode,
          duration: window._iaDuration,
          target_score: window._iaTarget,
        };
      } else if (game.game_type === "hanabi") {
        options = {
          rainbow: Boolean(window._hanabiRainbow),
        };
      } else if (game.game_type === "acerte_ou_caia") {
        options = {
          duration: Number(window._aocDuration || 30),
        };
      }
      send({ type: "start_match", options });
    });

    container.querySelectorAll("[data-kick]").forEach((btn) => {
      btn.addEventListener("click", () => {
        send({ type: "kick_player", target_player_id: btn.dataset.kick });
      });
    });

    container.querySelectorAll("[data-transfer]").forEach((btn) => {
      btn.addEventListener("click", () => {
        send({ type: "transfer_host", target_player_id: btn.dataset.transfer });
      });
    });
  },
};
