(function () {
  const STORAGE_ID = "mangue_player_id";
  const STORAGE_NAME = "mangue_player_name";
  const STORAGE_AVATAR = "mangue_player_avatar";
  const AVATARS = ["🦊", "🐙", "🦖", "🧙", "🤖", "🐸", "🦁", "🐱", "🦄", "🐼", "🐝", "👻"];

  const state = {
    playerId: localStorage.getItem(STORAGE_ID) || null,
    playerName: localStorage.getItem(STORAGE_NAME) || "",
    playerAvatar: localStorage.getItem(STORAGE_AVATAR) || "🦊",
    activeRoomId: null,
    currentRoomId: null,
    publicUrl: null,
    hubWs: null,
    roomWs: null,
    roomReconnectTimer: null,
    lastRoomData: null,
  };

  function renderAvatarPicker() {
    const picker = document.getElementById("avatar-picker");
    if (!picker) return;
    picker.innerHTML = AVATARS.map(
      (av) => `
        <button type="button" class="avatar-opt ${state.playerAvatar === av ? "selected" : ""}" data-avatar="${av}" title="Peão ${av}">
          ${av}
        </button>
      `
    ).join("");
    picker.querySelectorAll("[data-avatar]").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.playerAvatar = btn.dataset.avatar;
        localStorage.setItem(STORAGE_AVATAR, state.playerAvatar);
        renderAvatarPicker();
      });
    });
  }

  async function refreshPublicUrl() {
    try {
      const res = await fetch("/api/public-url");
      if (res.ok) {
        const d = await res.json();
        state.publicUrl = d.public_url || null;
      }
    } catch (_) {}
  }

  window.getShareUrl = function getShareUrl() {
    const origin = window.location.origin;
    const isLocal = /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(origin);
    if (!isLocal) return origin;
    return state.publicUrl || origin;
  };

  window.escapeHtml = function escapeHtml(str) {
    return String(str ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  };

  function wsUrl(path) {
    const proto = window.location.protocol === "https:" ? "wss:" : "ws:";
    return `${proto}//${window.location.host}${path}`;
  }

  function showToast(message, isError = false) {
    const container = document.getElementById("toast-container");
    const el = document.createElement("div");
    el.className = `toast ${isError ? "error" : ""}`;
    el.textContent = message;
    container.appendChild(el);
    if (isError && window.MangueFX) {
      window.MangueFX.revealErr();
      window.MangueFX.shake(el);
    }
    setTimeout(() => {
      el.remove();
    }, 4000);
  }

  function closeMobileMenu() {
    const topbar = document.getElementById("topbar");
    const menuBtn = document.getElementById("btn-mobile-menu");
    if (topbar) topbar.classList.remove("menu-open");
    if (menuBtn) {
      menuBtn.textContent = "☰";
      menuBtn.setAttribute("aria-expanded", "false");
    }
  }

  function showView(viewId) {
    document.querySelectorAll(".view").forEach((v) => v.classList.remove("active"));
    document.getElementById(viewId).classList.add("active");

    const topUser = document.getElementById("topbar-user");
    const topActions = document.getElementById("topbar-actions");
    const backBtn = document.getElementById("btn-back-hub");
    const loggedIn = Boolean(state.playerId);
    topUser.style.display = loggedIn ? "flex" : "none";
    if (topActions) {
      topActions.style.display = loggedIn ? "flex" : "none";
      topActions.classList.toggle("is-hidden", !loggedIn);
    }
    backBtn.style.display = viewId === "view-room" || viewId === "view-sala" ? "inline-flex" : "none";
    closeMobileMenu();
    if (viewId !== "view-sala" && window.Sala) window.Sala.leave();
  }

  // ---------------------------------------------------------------- Modo Sala (1 celular)
  function leaveSala() {
    try { sessionStorage.removeItem("mangue_in_sala"); } catch (_) {}
    if (window.Sala) window.Sala.leave();
    document.getElementById("sala-stage").innerHTML = "";
    if (state.playerId) {
      showView("view-hub");
      connectHub();
    } else {
      showSalaHub();
    }
  }

  function showSalaHub() {
    closeHubWs();
    showView("view-sala");
    document.getElementById("sala-stage").innerHTML = "";
    const hub = document.getElementById("sala-hub");
    hub.style.display = "block";
    const grid = document.getElementById("sala-grid");
    grid.innerHTML = window.Sala.cardsHtml();
    window.Sala.bindCards(grid, openSalaGame);
  }

  function openSalaGame(gameId) {
    closeHubWs();
    try { sessionStorage.setItem("mangue_in_sala", "1"); } catch (_) {}
    showView("view-sala");
    document.getElementById("sala-hub").style.display = "none";
    window.scrollTo(0, 0);
    window.Sala.open(document.getElementById("sala-stage"), gameId, leaveSala);
  }

  function renderLocalCards() {
    const grid = document.getElementById("local-grid");
    if (!grid || !window.Sala) return;
    grid.innerHTML = window.Sala.cardsHtml();
    window.Sala.bindCards(grid, openSalaGame);
    const banner = document.getElementById("sala-resume-banner");
    if (window.Sala.hasCurrent()) {
      banner.style.display = "flex";
      document.getElementById("sala-resume-text").textContent = `Continuar ${window.Sala.currentTitle()} de onde parou.`;
    } else {
      banner.style.display = "none";
    }
  }

  async function login(name, playerId) {
    const res = await fetch("/api/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: name || "",
        player_id: playerId || null,
        avatar: state.playerAvatar || "🦊",
      }),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.detail || "Falha ao conectar.");
    }
    const data = await res.json();
    state.playerId = data.player_id;
    state.playerName = data.name;
    state.playerAvatar = data.avatar || state.playerAvatar || "🦊";
    state.activeRoomId = data.active_room_id;

    localStorage.setItem(STORAGE_ID, data.player_id);
    localStorage.setItem(STORAGE_NAME, data.name);
    localStorage.setItem(STORAGE_AVATAR, state.playerAvatar);
    document.getElementById("hud-player-name").textContent = data.name;
    const avEl = document.getElementById("hud-player-avatar");
    if (avEl) avEl.textContent = state.playerAvatar;
    return data;
  }

  function renderHubGames(games) {
    const grid = document.getElementById("games-grid");
    const themeByGame = {
      acerte_ou_caia: { accent: "game-accent-orange", btn: "btn-yellow" },
      ito: { accent: "game-accent-yellow", btn: "btn-primary" },
      resistance: { accent: "game-accent-pink", btn: "btn-pink" },
      sintonia: { accent: "game-accent-blue", btn: "btn-blue" },
      artista_falso: { accent: "game-accent-purple", btn: "btn-purple" },
      flip7: { accent: "game-accent-green", btn: "btn-green" },
      hanabi: { accent: "game-accent-purple", btn: "btn-purple" },
      imagem_acao: { accent: "game-accent-yellow", btn: "btn-primary" },
      onde_estamos: { accent: "game-accent-pink", btn: "btn-pink" },
      parlamento: { accent: "game-accent-pink", btn: "btn-pink" },
      sueca: { accent: "game-accent-yellow", btn: "btn-primary" },
      placar: { accent: "game-accent-orange", btn: "btn-primary" },
      caixa_mesa: { accent: "game-accent-blue", btn: "btn-blue" },
    };

    grid.innerHTML = games
      .map((g) => {
        const theme = themeByGame[g.game_type] || { accent: "game-accent-yellow", btn: "btn-primary" };
        const statusBadge = g.has_active_match
          ? `<span class="badge badge-yellow">⚡ EM PARTIDA (${g.match_players_count})</span>`
          : `<span class="badge badge-green">● LOBBY ABERTO</span>`;

        return `
          <article class="cyber-panel game-card ${theme.accent}">
            <div class="game-card-band" aria-hidden="true"></div>
            <div class="game-card-body">
              <div>
                <div class="game-card-top">
                  <div>
                    <span class="eyebrow mono">${window.escapeHtml(g.subtitle)}</span>
                    <h3>${window.escapeHtml(g.title)}</h3>
                  </div>
                  ${statusBadge}
                </div>
                <p class="text-muted" style="margin-top:10px;">${window.escapeHtml(g.description)}</p>
              </div>

              <div>
                <div class="game-card-stats mono" style="margin-bottom:14px;">
                  <span>👥 ${g.online_count} online na sala</span>
                  <span>• ${g.min_players}–${g.max_players} jogadores</span>
                  ${g.host_name ? `<span>• Mestre: ${window.escapeHtml(g.host_name)}</span>` : ""}
                </div>
                <button class="btn ${theme.btn} btn-block" data-enter-room="${g.room_id}">
                  ENTRAR NA MESA ▸
                </button>
              </div>
            </div>
          </article>
        `;
      })
      .join("");

    grid.querySelectorAll("[data-enter-room]").forEach((btn) => {
      btn.addEventListener("click", () => {
        enterRoom(btn.dataset.enterRoom);
      });
    });

    // Rejoin banner if player is part of an active match
    const banner = document.getElementById("rejoin-banner");
    if (state.activeRoomId) {
      const matched = games.find((g) => g.room_id === state.activeRoomId && g.has_active_match);
      if (matched) {
        banner.style.display = "flex";
        document.getElementById("rejoin-banner-text").textContent =
          `Você está participando de uma partida ativa de ${matched.title}.`;
      } else {
        banner.style.display = "none";
      }
    } else {
      banner.style.display = "none";
    }
  }

  function connectHub() {
    closeHubWs();
    renderLocalCards();
    fetch("/api/games")
      .then((r) => r.json())
      .then((d) => renderHubGames(d.games || []))
      .catch(() => {});

    const ws = new WebSocket(wsUrl("/ws/hub"));
    state.hubWs = ws;
    ws.onmessage = (ev) => {
      try {
        const msg = JSON.parse(ev.data);
        if (msg.type === "hub_state") {
          renderHubGames(msg.games || []);
        }
      } catch (_) {}
    };
  }

  function closeHubWs() {
    if (state.hubWs) {
      try { state.hubWs.close(); } catch (_) {}
      state.hubWs = null;
    }
  }

  function closeRoomWs(sendLeave = false) {
    if (window.AcerteOuCaiaGameView && typeof window.AcerteOuCaiaGameView._clearTimer === "function") {
      window.AcerteOuCaiaGameView._clearTimer();
    }
    if (window.MangueFX && typeof window.MangueFX.stopTensionMusic === "function") {
      window.MangueFX.stopTensionMusic();
    }
    if (state.roomReconnectTimer) {
      clearTimeout(state.roomReconnectTimer);
      state.roomReconnectTimer = null;
    }
    if (state.roomWs) {
      if (sendLeave && state.roomWs.readyState === WebSocket.OPEN) {
        try {
          state.roomWs.send(JSON.stringify({ type: "leave_room" }));
        } catch (_) {}
      }
      state.roomWs.onclose = null;
      try { state.roomWs.close(); } catch (_) {}
      state.roomWs = null;
    }
  }

  function sendRoomMsg(payload) {
    if (!state.roomWs || state.roomWs.readyState !== WebSocket.OPEN) {
      showToast("Conexão perdida. Reconectando...", true);
      return;
    }
    state.roomWs.send(JSON.stringify(payload));
  }

  function renderRoom(data) {
    state.lastRoomData = data;
    const { room, match, you } = data;
    const header = document.getElementById("room-header");
    header.classList.toggle("in-match", Boolean(match));

    document.getElementById("room-title").textContent = room.game.title;
    document.getElementById("room-subtitle").textContent = room.game.subtitle;

    const claimBtn = document.getElementById("btn-claim-host");
    claimBtn.style.display = !you.is_host && !room.host_online ? "inline-flex" : "none";

    const endBtn = document.getElementById("btn-end-match");
    endBtn.style.display = you.is_host && match ? "inline-flex" : "none";

    const stage = document.getElementById("room-stage");
    if (!match) {
      window.LobbyView.render(stage, data, sendRoomMsg);
    } else if (room.game.game_type === "ito") {
      window.ItoGameView.render(stage, data, sendRoomMsg);
    } else if (room.game.game_type === "resistance") {
      window.ResistanceGameView.render(stage, data, sendRoomMsg);
    } else if (room.game.game_type === "sintonia") {
      window.SintoniaGameView.render(stage, data, sendRoomMsg);
    } else if (room.game.game_type === "artista_falso") {
      window.ArtistaFalsoGameView.render(stage, data, sendRoomMsg);
    } else if (room.game.game_type === "flip7") {
      window.Flip7GameView.render(stage, data, sendRoomMsg);
    } else if (room.game.game_type === "imagem_acao") {
      window.ImagemAcaoGameView.render(stage, data, sendRoomMsg);
    } else if (room.game.game_type === "onde_estamos") {
      window.OndeEstamosGameView.render(stage, data, sendRoomMsg);
    } else if (room.game.game_type === "parlamento") {
      window.ParlamentoGameView.render(stage, data, sendRoomMsg);
    } else if (room.game.game_type === "sueca") {
      window.SuecaGameView.render(stage, data, sendRoomMsg);
    } else if (room.game.game_type === "placar") {
      window.PlacarGameView.render(stage, data, sendRoomMsg);
    } else if (room.game.game_type === "caixa_mesa") {
      window.CaixaMesaGameView.render(stage, data, sendRoomMsg);
    } else if (room.game.game_type === "hanabi") {
      window.HanabiGameView.render(stage, data, sendRoomMsg);
    } else if (room.game.game_type === "acerte_ou_caia") {
      window.AcerteOuCaiaGameView.render(stage, data, sendRoomMsg);
    }
  }

  function enterRoom(roomId) {
    closeHubWs();
    closeRoomWs(false);
    state.currentRoomId = roomId;
    showView("view-room");

    const connDot = document.getElementById("room-conn-dot");
    connDot.className = "status-dot reconnecting";
    connDot.title = "Conectando...";

    const url = wsUrl(`/ws/rooms/${encodeURIComponent(roomId)}?player_id=${encodeURIComponent(state.playerId)}`);
    const ws = new WebSocket(url);
    state.roomWs = ws;

    ws.onopen = () => {
      connDot.className = "status-dot online";
      connDot.title = "Conectado";
    };

    ws.onmessage = (ev) => {
      try {
        const msg = JSON.parse(ev.data);
        if (msg.type === "room_state") {
          renderRoom(msg);
        } else if (msg.type === "reaction") {
          if (window.MangueFX) {
            window.MangueFX.spawnReaction(msg.emoji, msg.sender_name, msg.sender_avatar);
          }
        } else if (msg.type === "soundboard") {
          if (window.MangueFX) {
            window.MangueFX.playSoundboard(msg.sound_id, msg.sender_name, msg.sender_avatar);
          }
        } else if (msg.type === "error") {
          showToast(msg.message || "Ação inválida.", true);
        }
      } catch (_) {}
    };

    ws.onclose = () => {
      connDot.className = "status-dot reconnecting";
      connDot.title = "Reconectando...";
      if (state.currentRoomId === roomId) {
        state.roomReconnectTimer = setTimeout(() => {
          if (state.currentRoomId === roomId) {
            enterRoom(roomId);
          }
        }, 2000);
      }
    };
  }

  async function goToHub() {
    closeRoomWs(true);
    state.currentRoomId = null;
    try {
      await login(state.playerName, state.playerId);
    } catch (_) {}
    showView("view-hub");
    connectHub();
  }

  // Event listeners
  document.getElementById("login-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const input = document.getElementById("input-player-name");
    const name = input.value.trim();
    if (!name) return;
    try {
      // Pass existing playerId only if name matches; otherwise let server match by name
      const pidToSend = state.playerName.toLowerCase() === name.toLowerCase() ? state.playerId : null;
      await login(name, pidToSend);
      showView("view-hub");
      connectHub();
    } catch (err) {
      showToast(err.message, true);
    }
  });

  document.getElementById("btn-back-hub").addEventListener("click", () => {
    if (document.getElementById("view-sala").classList.contains("active")) {
      if (window.Sala.hasCurrent() && !confirm("Sair do jogo na sala? Ele fica salvo para continuar depois.")) return;
      leaveSala();
      return;
    }
    goToHub();
  });
  document.getElementById("btn-sala-guest").addEventListener("click", () => {
    if (window.Sala.hasCurrent()) openSalaGame(null);
    else showSalaHub();
  });
  document.getElementById("btn-sala-back").addEventListener("click", () => {
    showView(state.playerId ? "view-hub" : "view-login");
    if (state.playerId) connectHub();
  });
  document.getElementById("btn-sala-resume").addEventListener("click", () => openSalaGame(null));
  document.getElementById("brand-home").addEventListener("click", () => {
    if (window.Sala) window.Sala.leave();
    if (state.playerId) goToHub();
    else showView("view-login");
  });

  document.getElementById("btn-switch-user").addEventListener("click", () => {
    closeRoomWs(true);
    closeHubWs();
    state.currentRoomId = null;
    state.playerId = null;
    localStorage.removeItem(STORAGE_ID);
    document.getElementById("input-player-name").value = state.playerName;
    showView("view-login");
  });

  document.getElementById("btn-rejoin-active").addEventListener("click", () => {
    if (state.activeRoomId) enterRoom(state.activeRoomId);
  });

  document.getElementById("btn-claim-host").addEventListener("click", () => {
    sendRoomMsg({ type: "claim_host" });
  });

  document.getElementById("btn-end-match").addEventListener("click", () => {
    if (confirm("Encerrar a partida atual e voltar ao lobby?")) {
      sendRoomMsg({ type: "end_match" });
    }
  });

  // QR Code modal
  document.getElementById("btn-show-qr").addEventListener("click", async () => {
    await refreshPublicUrl();
    const shareUrl = window.getShareUrl();
    document.getElementById("qr-modal-url").textContent = shareUrl;
    document.getElementById("qr-modal-img").src = `/api/qr?url=${encodeURIComponent(shareUrl)}`;
    document.getElementById("qr-modal").style.display = "flex";
  });

  document.getElementById("btn-close-qr").addEventListener("click", () => {
    document.getElementById("qr-modal").style.display = "none";
  });

  document.getElementById("qr-modal").addEventListener("click", (e) => {
    if (e.target.id === "qr-modal") {
      document.getElementById("qr-modal").style.display = "none";
    }
  });

  document.getElementById("btn-copy-url").addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(window.getShareUrl());
      showToast("Link copiado!");
    } catch (_) {
      showToast("Copie o link exibido abaixo do QR Code.");
    }
  });

  // --- Reaction & Soundboard Dock ---
  document.querySelectorAll("[data-react]").forEach((btn) => {
    btn.addEventListener("click", () => {
      sendRoomMsg({ type: "reaction", emoji: btn.dataset.react });
    });
  });

  const sbPopover = document.getElementById("soundboard-popover");
  document.getElementById("btn-open-soundboard")?.addEventListener("click", () => {
    if (!sbPopover) return;
    sbPopover.style.display = sbPopover.style.display === "none" ? "block" : "none";
  });
  document.getElementById("btn-close-soundboard")?.addEventListener("click", () => {
    if (sbPopover) sbPopover.style.display = "none";
  });
  document.querySelectorAll("[data-sfx-board]").forEach((btn) => {
    btn.addEventListener("click", () => {
      sendRoomMsg({ type: "soundboard", sound_id: btn.dataset.sfxBoard });
      if (sbPopover) sbPopover.style.display = "none";
    });
  });

  // --- Game Night Championship Modal ---
  async function loadGameNightModal() {
    const podiumEl = document.getElementById("gamenight-podium");
    const quickEl = document.getElementById("gamenight-quick-room");
    if (!podiumEl) return;
    try {
      const res = await fetch("/api/game-night");
      const data = res.ok ? await res.json() : { entries: [] };
      const entries = data.entries || [];
      if (!entries.length) {
        podiumEl.innerHTML = `<div class="queue-empty mono" style="padding:16px;">Nenhuma vitória registrada na noite ainda. Some +1 pt para quem vencer cada jogo!</div>`;
      } else {
        const medals = ["🥇", "🥈", "🥉"];
        podiumEl.innerHTML = `
          <div class="gn-list">
            ${entries
              .map(
                (e, i) => `
                <div class="gn-row ${i === 0 ? "is-first" : ""}">
                  <div style="display:flex;align-items:center;gap:8px;">
                    <span class="placar-rank mono">${medals[i] || `#${i + 1}`}</span>
                    <span>${window.escapeHtml(e.avatar || "🦊")}</span>
                    <strong>${window.escapeHtml(e.name)}</strong>
                  </div>
                  <div style="display:flex;align-items:center;gap:6px;">
                    <span class="badge badge-yellow mono">${e.points} PTS</span>
                    <button type="button" class="btn btn-green btn-sm" data-gn-plus="${window.escapeHtml(e.name)}">+1</button>
                  </div>
                </div>
              `
              )
              .join("")}
          </div>
        `;
        podiumEl.querySelectorAll("[data-gn-plus]").forEach((btn) => {
          btn.addEventListener("click", () => awardGameNight([btn.dataset.gnPlus], 1));
        });
      }

      // Quick buttons for current room members
      const members = (state.lastRoomData?.room?.members || []).filter((m) => !m.is_screen);
      if (quickEl) {
        quickEl.innerHTML = members.length
          ? `<span class="mono text-muted" style="font-size:0.72rem;">+1 PT RÁPIDO:</span>` +
            members
              .map(
                (m) =>
                  `<button type="button" class="pool-pill" data-gn-quick="${window.escapeHtml(m.name)}">${window.escapeHtml(m.avatar || "🦊")} ${window.escapeHtml(m.name)}</button>`
              )
              .join("")
          : "";
        quickEl.querySelectorAll("[data-gn-quick]").forEach((btn) => {
          btn.addEventListener("click", () => awardGameNight([btn.dataset.gnQuick], 1));
        });
      }
    } catch (_) {}
  }

  async function awardGameNight(names, points = 1) {
    try {
      const res = await fetch("/api/game-night/award", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ names, points }),
      });
      if (res.ok) {
        if (window.MangueFX) window.MangueFX.revealOk();
        await loadGameNightModal();
      }
    } catch (_) {}
  }

  document.getElementById("btn-game-night")?.addEventListener("click", async () => {
    document.getElementById("gamenight-modal").style.display = "flex";
    await loadGameNightModal();
  });
  document.getElementById("btn-close-gamenight")?.addEventListener("click", () => {
    document.getElementById("gamenight-modal").style.display = "none";
  });
  document.getElementById("gamenight-modal")?.addEventListener("click", (e) => {
    if (e.target.id === "gamenight-modal") {
      document.getElementById("gamenight-modal").style.display = "none";
    }
  });
  document.getElementById("gamenight-award-form")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const input = document.getElementById("gamenight-name-input");
    const name = (input?.value || "").trim();
    if (!name) return;
    input.value = "";
    await awardGameNight([name], 1);
  });
  document.getElementById("btn-gamenight-celebrate")?.addEventListener("click", () => {
    if (window.MangueFX) {
      window.MangueFX.victory();
      window.MangueFX.confetti(56);
    }
  });
  document.getElementById("btn-gamenight-reset")?.addEventListener("click", async () => {
    if (!confirm("Zerar todo o Ranking da Noite de Jogos?")) return;
    await fetch("/api/game-night/reset", { method: "POST" });
    await loadGameNightModal();
  });

  // Mobile expandable header menu
  const mobileMenuBtn = document.getElementById("btn-mobile-menu");
  if (mobileMenuBtn) {
    mobileMenuBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      const topbar = document.getElementById("topbar");
      const isOpen = topbar.classList.toggle("menu-open");
      mobileMenuBtn.textContent = isOpen ? "✕" : "☰";
      mobileMenuBtn.setAttribute("aria-expanded", String(isOpen));
    });
  }

  document.getElementById("topbar-actions")?.addEventListener("click", (e) => {
    if (e.target.closest("button")) {
      closeMobileMenu();
    }
  });

  document.addEventListener("click", (e) => {
    const topbar = document.getElementById("topbar");
    if (topbar && topbar.classList.contains("menu-open") && !topbar.contains(e.target)) {
      closeMobileMenu();
    }
  });

  // Auto-login on load if session exists
  async function bootstrap() {
    renderAvatarPicker();
    let inSala = false;
    try { inSala = sessionStorage.getItem("mangue_in_sala") === "1"; } catch (_) {}
    if (inSala && window.Sala && window.Sala.hasCurrent()) {
      if (state.playerId) {
        document.getElementById("hud-player-name").textContent = state.playerName;
        const avEl = document.getElementById("hud-player-avatar");
        if (avEl) avEl.textContent = state.playerAvatar || "🦊";
      }
      openSalaGame(null);
      refreshPublicUrl();
      return;
    }
    await refreshPublicUrl();
    if (state.playerId || state.playerName) {
      try {
        await login(state.playerName, state.playerId);
        showView("view-hub");
        connectHub();
        return;
      } catch (_) {
        // Fallback to login screen
      }
    }
    showView("view-login");
  }

  bootstrap();
})();
