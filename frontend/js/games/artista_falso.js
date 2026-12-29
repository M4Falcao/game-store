window._artistaHideSecret = false;
window._afFxPrev = null;

window.ArtistaFalsoGameView = {
  _triggerFeedback(state, you, playerMap, container) {
    const FX = window.MangueFX;
    if (!FX) return;
    const strokesCount = (state.strokes || []).length;
    const isMyTurn = state.phase === "drawing" && state.current_drawer_id === you.player_id;
    const prev = window._afFxPrev;
    window._afFxPrev = {
      round: state.round_number,
      phase: state.phase,
      strokesCount,
      isMyTurn,
    };
    if (!prev) return;

    if (state.phase === "finished" && prev.phase !== "finished") {
      const artistsWon = state.winner === "artists";
      const fakeName = playerMap[state.fake_artist_id]?.name || "???";
      FX.showCardReveal({
        eyebrow: "O ARTISTA FALSO ERA",
        value: `🎭 ${fakeName}`,
        subtitle: artistsWon
          ? `DESCOBERTO! Palavra: ${state.word || ""}`
          : `ESCAPOU! Palavra: ${state.word || ""}`,
        tone: artistsWon ? "green" : "pink",
        onFlipSound: artistsWon ? "victory" : "defeat",
        confetti: artistsWon,
        flash: artistsWon ? "green" : "red",
        suspenseMs: 440,
        holdMs: 1700,
      });
      return;
    }
    if (state.phase === "voting" && prev.phase !== "voting") {
      FX.showSplash({
        icon: "🎭",
        title: "HORA DE VOTAR!",
        subtitle: "Quem é o Artista Falso?",
        tone: "purple",
        sound: "drumroll",
        holdMs: 1100,
      });
      return;
    }
    if (isMyTurn && !prev.isMyTurn) {
      FX.showSplash({
        icon: "✏️",
        title: "SUA VEZ DE DESENHAR!",
        subtitle: "Faça 1 traço contínuo sem tirar o dedo.",
        tone: "green",
        sound: "turn",
        holdMs: 950,
      });
      FX.pop(container.querySelector(".af-canvas-wrap"));
      return;
    }
    if (strokesCount > prev.strokesCount) {
      FX.place();
    } else if (state.round_number !== prev.round) {
      FX.swoosh();
    }
  },

  _drawStrokes(canvas, strokes, liveStroke) {
    const ctx = canvas.getContext("2d");
    const w = canvas.width;
    const h = canvas.height;

    // Warm sketchbook paper surface
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = "#fffdf7";
    ctx.fillRect(0, 0, w, h);

    // Subtle graph-paper grid
    ctx.strokeStyle = "rgba(20, 20, 26, 0.08)";
    ctx.lineWidth = 1;
    for (let x = 50; x < w; x += 50) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, h);
      ctx.stroke();
    }
    for (let y = 50; y < h; y += 50) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(w, y);
      ctx.stroke();
    }

    const all = liveStroke ? [...strokes, liveStroke] : strokes;
    for (const s of all) {
      const pts = s.points;
      if (!pts || pts.length < 2) continue;
      ctx.save();
      ctx.strokeStyle = s.color || "#2563eb";
      ctx.lineWidth = 7;
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      ctx.shadowBlur = 0;

      ctx.beginPath();
      ctx.moveTo(pts[0][0], pts[0][1]);
      for (let i = 1; i < pts.length - 1; i++) {
        const mx = (pts[i][0] + pts[i + 1][0]) / 2;
        const my = (pts[i][1] + pts[i + 1][1]) / 2;
        ctx.quadraticCurveTo(pts[i][0], pts[i][1], mx, my);
      }
      const last = pts[pts.length - 1];
      ctx.lineTo(last[0], last[1]);
      ctx.stroke();
      ctx.restore();
    }
  },

  render(container, data, send) {
    const { match, you } = data;
    const state = match.state;
    const isScreen = Boolean(you.is_screen);
    const playerMap = {};
    state.players.forEach((p) => {
      playerMap[p.id] = p;
    });

    const isDrawing = state.phase === "drawing";
    const isVoting = state.phase === "voting";
    const isFinished = state.phase === "finished";
    const drawer = state.current_drawer_id ? playerMap[state.current_drawer_id] : null;
    const drawerColor = state.current_drawer_id ? state.colors[state.current_drawer_id] : "#00f0ff";
    const isMyTurn = isDrawing && state.current_drawer_id === you.player_id;
    const canDraw = isDrawing && (isMyTurn || isScreen);

    // 1. Secret Word Card (never shown on Tela; tap anywhere to hide/show)
    let topBannerHtml = "";
    if (isScreen) {
      topBannerHtml = `
        <div class="screen-banner">
          <div>
            <span class="badge badge-cyan mono">📺 MODO TELA • RODADA #${state.round_number}</span>
            <strong style="margin-left:10px;font-size:1.15rem;">CATEGORIA: <span class="text-yellow">${window.escapeHtml(state.category)}</span></strong>
          </div>
          ${
            isDrawing && drawer
              ? `<span class="badge mono" style="background:#ffffff;color:#14141a;">
                  <span class="color-dot" style="background:${drawerColor};"></span>
                  ✏ VEZ DE ${window.escapeHtml(drawer.name)} (VOLTA ${state.current_lap}/${state.total_laps})
                </span>`
              : ""
          }
        </div>
      `;
    } else if (state.is_participant) {
      const isFake = state.is_fake_artist;
      topBannerHtml = `
        <div class="secret-card ${!window._artistaHideSecret && isFake ? "role-spy" : ""}" id="af-toggle-secret" style="margin-bottom:14px;" title="Toque para ocultar ou mostrar">
          <div>
            <span class="eyebrow mono">CATEGORIA: <strong class="text-yellow">${window.escapeHtml(state.category)}</strong></span>
            ${
              window._artistaHideSecret
                ? `<div class="secret-masked">OCULTO</div>`
                : isFake
                  ? `<h3 class="text-pink" style="margin-top:2px;">🎭 ARTISTA FALSO</h3>
                     <p class="text-muted" style="font-size:0.84rem;">Você só sabe a categoria. Finja que sabe o tema!</p>`
                  : `<h2 class="text-cyan" style="margin-top:2px;">${window.escapeHtml(state.word)}</h2>`
            }
          </div>
          <div style="text-align:right;">
            <span class="color-swatch-pill mono">
              <span class="color-dot" style="background:${state.my_color};box-shadow:0 0 8px ${state.my_color};"></span>
              SUA COR
            </span>
            <div class="secret-tap-hint" style="margin-top:6px;">${window._artistaHideSecret ? "👁 MOSTRAR" : "🙈 OCULTAR"}</div>
          </div>
        </div>
      `;
    }

    // 2. Finished Result Banner
    let resultBannerHtml = "";
    if (isFinished) {
      const artistsWon = state.winner === "artists";
      const fakePlayer = playerMap[state.fake_artist_id];
      resultBannerHtml = `
        <div class="result-banner ${artistsWon ? "" : "defeat"}">
          <h3 class="${artistsWon ? "text-green" : "text-pink"}">
            ${artistsWon ? "🎨 ARTISTAS DESCOBRIRAM O IMPOSTOR!" : "🎭 O ARTISTA FALSO ESCAPOU!"}
          </h3>
          <p style="margin-top:6px;">
            Tema secreto: <strong class="text-yellow">${window.escapeHtml(state.word)}</strong> &nbsp;•&nbsp;
            Artista Falso: <strong class="text-pink">${window.escapeHtml(fakePlayer?.name || "?")}</strong>
          </p>
          ${
            artistsWon
              ? `<p class="text-muted" style="font-size:0.84rem;margin-top:4px;">Regra clássica: se o Artista Falso acertar o tema em voz alta agora, ele rouba a vitória!</p>`
              : ""
          }
          ${
            you.is_host
              ? `<button id="af-new-round" class="btn btn-green" style="margin-top:12px;">NOVA RODADA ▸</button>`
              : ""
          }
        </div>
      `;
    }

    // 3. Player Color Legend / Turn Roster
    const rosterHtml = state.players
      .map((p) => {
        const col = state.colors[p.id];
        const active = isDrawing && state.current_drawer_id === p.id;
        const isFakeReveal = isFinished && p.id === state.fake_artist_id;
        const voteCount = isFinished ? (state.vote_tally?.[p.id] || 0) : null;
        return `
          <span class="af-player-chip ${active ? "active" : ""}" style="${active ? `border-color:${col};box-shadow:0 0 12px ${col}55;` : ""}">
            <span class="color-dot" style="background:${col};box-shadow:0 0 6px ${col};"></span>
            <span>${window.escapeHtml(p.name)}</span>
            ${active ? `<strong style="color:${col};">✏</strong>` : ""}
            ${isFakeReveal ? `<span class="badge badge-pink">FALSO</span>` : ""}
            ${voteCount !== null && voteCount > 0 ? `<span class="badge badge-yellow mono">${voteCount}v</span>` : ""}
          </span>
        `;
      })
      .join("");

    // 4. Turn Prompt Banner above canvas
    let canvasHeaderHtml = "";
    if (isDrawing && drawer) {
      canvasHeaderHtml = `
        <div class="af-canvas-header">
          <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
            <span class="color-dot" style="background:${drawerColor};box-shadow:0 0 8px ${drawerColor};"></span>
            <strong>${
              isMyTurn
                ? "SUA VEZ! Faça 1 único traço contínuo"
                : `Vez de ${window.escapeHtml(drawer.name)}`
            }</strong>
          </div>
          <span class="badge badge-cyan mono">VOLTA ${state.current_lap}/${state.total_laps} • ${state.turn_index}/${state.total_turns}</span>
        </div>
      `;
    } else if (isVoting) {
      canvasHeaderHtml = `
        <div class="af-canvas-header">
          <strong class="text-yellow">🗳 OBRA CONCLUÍDA! QUEM É O ARTISTA FALSO?</strong>
          <span class="badge badge-yellow mono">${state.voted_ids.length}/${state.players.length} VOTOS</span>
        </div>
      `;
    } else {
      canvasHeaderHtml = `
        <div class="af-canvas-header">
          <strong class="text-cyan">OBRA FINAL — ${window.escapeHtml(state.word || "")}</strong>
          <span class="badge badge-cyan mono">${state.strokes.length} TRAÇOS</span>
        </div>
      `;
    }

    // 5. Voting Panel (shown during voting phase)
    let votingPanelHtml = "";
    if (isVoting) {
      const votedSet = new Set(state.voted_ids || []);
      const voteCards = state.players
        .map((p) => {
          const col = state.colors[p.id];
          const isMe = p.id === you.player_id;
          const isMyPick = state.my_vote === p.id;
          const hasVoted = votedSet.has(p.id);
          const clickable = state.is_participant && !isScreen && !isMe;
          return `
            <div class="agent-card ${clickable ? "selectable" : ""} ${isMyPick ? "selected" : ""}" data-vote-suspect="${clickable ? p.id : ""}">
              <div style="display:flex;align-items:center;justify-content:center;gap:7px;">
                <span class="color-dot" style="background:${col};"></span>
                <span class="player-name">${window.escapeHtml(p.name)}</span>
              </div>
              <div style="margin-top:6px;">
                ${isMyPick ? '<span class="badge badge-pink">SEU VOTO</span>' : ""}
                ${hasVoted ? '<span class="badge badge-green">✓ VOTOU</span>' : '<span class="badge badge-yellow">...</span>'}
              </div>
            </div>
          `;
        })
        .join("");

      votingPanelHtml = `
        <div class="cyber-panel accent-pink" style="margin-top:14px;">
          <span class="eyebrow mono">${
            isScreen
              ? "VOTAÇÃO EM ANDAMENTO NOS CELULARES"
              : "TOQUE NO JOGADOR SUSPEITO"
          }</span>
          <div class="agents-grid">${voteCards}</div>
          ${
            you.is_host
              ? `<button id="af-finish-voting" class="btn btn-yellow btn-sm" style="margin-top:8px;">ENCERRAR VOTAÇÃO AGORA</button>`
              : ""
          }
        </div>
      `;
    }

    container.innerHTML = `
      <div class="${isScreen ? "screen-stage" : ""}">
        ${resultBannerHtml}
        ${topBannerHtml}

        <div class="cyber-panel" style="padding:14px;">
          ${canvasHeaderHtml}

          <div class="af-canvas-wrap ${canDraw ? "can-draw" : ""}">
            <canvas id="af-canvas" width="1000" height="650"></canvas>
          </div>

          <div class="af-roster">${rosterHtml}</div>

          ${
            you.is_host && isDrawing && state.strokes.length > 0
              ? `<div style="margin-top:10px;display:flex;justify-content:flex-end;">
                  <button id="af-undo" class="btn btn-ghost btn-sm">↩ Desfazer último traço</button>
                </div>`
              : ""
          }
        </div>

        ${votingPanelHtml}
      </div>
    `;

    // Render existing strokes onto the shared canvas
    const canvas = container.querySelector("#af-canvas");
    if (canvas) {
      this._drawStrokes(canvas, state.strokes, null);

      if (canDraw) {
        let drawing = false;
        let points = [];

        const getCoords = (ev) => {
          const rect = canvas.getBoundingClientRect();
          return [
            ((ev.clientX - rect.left) / rect.width) * canvas.width,
            ((ev.clientY - rect.top) / rect.height) * canvas.height,
          ];
        };

        canvas.addEventListener("pointerdown", (ev) => {
          ev.preventDefault();
          drawing = true;
          canvas.setPointerCapture(ev.pointerId);
          points = [getCoords(ev)];
        });

        canvas.addEventListener("pointermove", (ev) => {
          if (!drawing) return;
          ev.preventDefault();
          const pt = getCoords(ev);
          const prev = points[points.length - 1];
          const dist = Math.hypot(pt[0] - prev[0], pt[1] - prev[1]);
          if (dist >= 4) {
            points.push(pt);
            this._drawStrokes(canvas, state.strokes, { color: drawerColor, points });
          }
        });

        const finishStroke = (ev) => {
          if (!drawing) return;
          drawing = false;
          const pt = getCoords(ev);
          points.push(pt);
          if (points.length >= 2) {
            send({
              type: "game_action",
              action: "submit_stroke",
              payload: { points },
            });
          }
          points = [];
        };

        canvas.addEventListener("pointerup", finishStroke);
        canvas.addEventListener("pointercancel", finishStroke);
      }
    }

    // Bind remaining events
    container.querySelector("#af-toggle-secret")?.addEventListener("click", () => {
      window._artistaHideSecret = !window._artistaHideSecret;
      this.render(container, data, send);
    });

    container.querySelector("#af-undo")?.addEventListener("click", () => {
      send({ type: "game_action", action: "undo_stroke", payload: {} });
    });

    container.querySelectorAll("[data-vote-suspect]").forEach((el) => {
      const sid = el.dataset.voteSuspect;
      if (!sid) return;
      el.addEventListener("click", () => {
        send({ type: "game_action", action: "cast_vote", payload: { suspect_id: sid } });
      });
    });

    container.querySelector("#af-finish-voting")?.addEventListener("click", () => {
      send({ type: "game_action", action: "finish_voting", payload: {} });
    });

    container.querySelector("#af-new-round")?.addEventListener("click", () => {
      send({ type: "game_action", action: "new_round", payload: {} });
    });

    this._triggerFeedback(state, you, playerMap, container);
  },
};
