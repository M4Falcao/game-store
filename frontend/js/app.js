(function () {
  const STORAGE_ID = "mangue_player_id";
  const STORAGE_NAME = "mangue_player_name";

  const state = {
    playerId: localStorage.getItem(STORAGE_ID) || null,
    playerName: localStorage.getItem(STORAGE_NAME) || "",
    activeRoomId: null,
    currentRoomId: null,
    publicUrl: null,
    hubWs: null,
    roomWs: null,
    roomReconnectTimer: null,
    lastRoomData: null,
  };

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
    setTimeout(() => {
      el.remove();
    }, 4000);
  }

  function showView(viewId) {
    document.querySelectorAll(".view").forEach((v) => v.classList.remove("active"));
    document.getElementById(viewId).classList.add("active");

    const topUser = document.getElementById("topbar-user");
    const backBtn = document.getElementById("btn-back-hub");
    topUser.style.display = state.playerId ? "flex" : "none";
    backBtn.style.display = viewId === "view-room" || viewId === "view-sala" ? "inline-flex" : "none";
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
      body: JSON.stringify({ name: name || "", player_id: playerId || null }),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.detail || "Falha ao conectar.");
    }
    const data = await res.json();
    state.playerId = data.player_id;
    state.playerName = data.name;
    state.activeRoomId = data.active_room_id;

    localStorage.setItem(STORAGE_ID, data.player_id);
    localStorage.setItem(STORAGE_NAME, data.name);
    document.getElementById("hud-player-name").textContent = data.name;
    return data;
  }

  function renderHubGames(games) {
    const grid = document.getElementById("games-grid");
    grid.innerHTML = games
      .map((g) => {
        const isPink = g.game_type === "resistance";
        const statusBadge = g.has_active_match
          ? `<span class="badge badge-yellow">⚡ EM PARTIDA (${g.match_players_count})</span>`
          : `<span class="badge badge-green">● LOBBY ABERTO</span>`;

        return `
          <article class="cyber-panel game-card ${isPink ? "accent-pink" : ""}">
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
              <button class="btn ${isPink ? "btn-pink" : "btn-primary"} btn-block" data-enter-room="${g.room_id}">
                ENTRAR NA MESA ▸
              </button>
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

  // Auto-login on load if session exists
  async function bootstrap() {
    let inSala = false;
    try { inSala = sessionStorage.getItem("mangue_in_sala") === "1"; } catch (_) {}
    if (inSala && window.Sala && window.Sala.hasCurrent()) {
      if (state.playerId) {
        document.getElementById("hud-player-name").textContent = state.playerName;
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
