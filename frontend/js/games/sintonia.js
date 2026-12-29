window._sintoniaHideTarget = false;
window._sintoniaFxPrev = null;

window.SintoniaGameView = {
  _triggerFeedback(state, container) {
    const FX = window.MangueFX;
    if (!FX) return;
    const pairKey = `${state.pair?.left || ""}|${state.pair?.right || ""}`;
    const prev = window._sintoniaFxPrev;
    window._sintoniaFxPrev = {
      round: state.round_number,
      phase: state.phase,
      pairKey,
      pts: state.last_points,
    };
    if (!prev) return;

    if (state.phase === "reveal" && prev.phase !== "reveal") {
      const pts = state.last_points ?? 0;
      if (pts >= 4) {
        FX.showSplash({
          icon: "🎯",
          title: "NA MOSCA! +4 PTS",
          subtitle: "Sintonia absoluta!",
          tone: "yellow",
          sound: "victory",
          confetti: true,
          flash: "yellow",
          holdMs: 1450,
        });
      } else if (pts === 3) {
        FX.showSplash({
          icon: "🔥",
          title: "MUITO PERTO! +3 PTS",
          subtitle: "Ótima leitura!",
          tone: "cyan",
          sound: "revealOk",
          flash: "cyan",
          holdMs: 1150,
        });
      } else if (pts === 2) {
        FX.showSplash({
          icon: "👍",
          title: "+2 PONTOS!",
          subtitle: "Na beiradinha!",
          tone: "green",
          sound: "revealOk",
          holdMs: 1050,
        });
      } else {
        FX.showSplash({
          icon: "😬",
          title: "0 PONTOS!",
          subtitle: "Passou longe dessa vez!",
          tone: "red",
          sound: "bustBoom",
          flash: "red",
          holdMs: 1200,
        });
        FX.shake(container.querySelector(".sintonia-svg"));
      }
      return;
    }
    if (state.phase === "guessing" && prev.phase === "psychic_peek") {
      FX.showSplash({
        icon: "🎛",
        title: "GIRE O PONTEIRO!",
        subtitle: "Debatam e travem a resposta na tela.",
        tone: "yellow",
        sound: "turn",
        holdMs: 950,
      });
      return;
    }
    if (pairKey !== prev.pairKey || state.round_number !== prev.round) {
      FX.swoosh();
      container.querySelectorAll(".concept-card").forEach((el) => FX.pop(el));
    }
  },
  // Convert 0..100 scale to SVG semicircle angle in radians (0 = PI left, 100 = 0 right)
  _valToRad(val) {
    const clamped = Math.max(0, Math.min(100, val));
    return Math.PI * (1 - clamped / 100);
  },

  _wedgePath(cx, cy, r, startVal, endVal) {
    const v1 = Math.max(0, Math.min(100, startVal));
    const v2 = Math.max(0, Math.min(100, endVal));
    if (v2 <= v1) return "";
    const a1 = this._valToRad(v1);
    const a2 = this._valToRad(v2);
    const x1 = cx + r * Math.cos(a1);
    const y1 = cy - r * Math.sin(a1);
    const x2 = cx + r * Math.cos(a2);
    const y2 = cy - r * Math.sin(a2);
    const largeArc = v2 - v1 > 50 ? 1 : 0;
    return `M ${cx} ${cy} L ${x1.toFixed(2)} ${y1.toFixed(2)} A ${r} ${r} 0 ${largeArc} 1 ${x2.toFixed(2)} ${y2.toFixed(2)} Z`;
  },

  _renderDialSvg({ target, dial, showTarget, showNeedle, interactive }) {
    const cx = 200;
    const cy = 200;
    const r = 172;

    let wedgesHtml = "";
    if (showTarget && target !== null && target !== undefined) {
      const p2 = this._wedgePath(cx, cy, r, target - 18, target + 18);
      const p3 = this._wedgePath(cx, cy, r, target - 11, target + 11);
      const p4 = this._wedgePath(cx, cy, r, target - 4, target + 4);

      const labelPos = (val, dist) => {
        const rad = this._valToRad(val);
        return {
          x: (cx + dist * Math.cos(rad)).toFixed(1),
          y: (cy - dist * Math.sin(rad)).toFixed(1),
        };
      };

      const pos4 = labelPos(target, r * 0.8);
      const pos3L = target - 7.5 >= 2 ? labelPos(target - 7.5, r * 0.78) : null;
      const pos3R = target + 7.5 <= 98 ? labelPos(target + 7.5, r * 0.78) : null;
      const pos2L = target - 14.5 >= 2 ? labelPos(target - 14.5, r * 0.76) : null;
      const pos2R = target + 14.5 <= 98 ? labelPos(target + 14.5, r * 0.76) : null;

      wedgesHtml = `
        <path d="${p2}" fill="#ff595e" stroke="#14141a" stroke-width="2" />
        <path d="${p3}" fill="#3b82f6" stroke="#14141a" stroke-width="2" />
        <path d="${p4}" fill="#ffd23f" stroke="#14141a" stroke-width="2" />
        <text x="${pos4.x}" y="${pos4.y}" fill="#14141a" font-size="15" font-weight="800" font-family="Space Grotesk, sans-serif" text-anchor="middle" dominant-baseline="middle">4</text>
        ${pos3L ? `<text x="${pos3L.x}" y="${pos3L.y}" fill="#ffffff" font-size="13" font-weight="800" font-family="Space Grotesk, sans-serif" text-anchor="middle" dominant-baseline="middle">3</text>` : ""}
        ${pos3R ? `<text x="${pos3R.x}" y="${pos3R.y}" fill="#ffffff" font-size="13" font-weight="800" font-family="Space Grotesk, sans-serif" text-anchor="middle" dominant-baseline="middle">3</text>` : ""}
        ${pos2L ? `<text x="${pos2L.x}" y="${pos2L.y}" fill="#ffffff" font-size="12" font-weight="800" font-family="Space Grotesk, sans-serif" text-anchor="middle" dominant-baseline="middle">2</text>` : ""}
        ${pos2R ? `<text x="${pos2R.x}" y="${pos2R.y}" fill="#ffffff" font-size="12" font-weight="800" font-family="Space Grotesk, sans-serif" text-anchor="middle" dominant-baseline="middle">2</text>` : ""}
      `;
    }

    // Crisp radial ticks
    let ticksHtml = "";
    for (let v = 10; v <= 90; v += 10) {
      const rad = this._valToRad(v);
      const x1 = (cx + (r - 10) * Math.cos(rad)).toFixed(1);
      const y1 = (cy - (r - 10) * Math.sin(rad)).toFixed(1);
      const x2 = (cx + r * Math.cos(rad)).toFixed(1);
      const y2 = (cy - r * Math.sin(rad)).toFixed(1);
      ticksHtml += `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="rgba(20,20,26,0.35)" stroke-width="2" />`;
    }

    let needleHtml = "";
    if (showNeedle) {
      const rad = this._valToRad(dial);
      const nx = (cx + (r - 6) * Math.cos(rad)).toFixed(2);
      const ny = (cy - (r - 6) * Math.sin(rad)).toFixed(2);
      needleHtml = `
        <line id="sintonia-needle-line" x1="${cx}" y1="${cy}" x2="${nx}" y2="${ny}" stroke="#14141a" stroke-width="6" stroke-linecap="round" />
        <circle id="sintonia-needle-tip" cx="${nx}" cy="${ny}" r="7.5" fill="#ff4d8d" stroke="#14141a" stroke-width="2.5" />
      `;
    }

    return `
      <svg id="sintonia-svg" class="sintonia-svg ${interactive ? "interactive" : ""}" viewBox="0 0 400 220" role="img" aria-label="Semicírculo Sintonia">
        <path d="M ${cx - r + 4} ${cy + 4} A ${r} ${r} 0 0 1 ${cx + r + 4} ${cy + 4} Z" fill="#14141a" />
        <path d="M ${cx - r} ${cy} A ${r} ${r} 0 0 1 ${cx + r} ${cy} Z" fill="#fffdf7" stroke="#14141a" stroke-width="3.5" />
        ${wedgesHtml}
        ${ticksHtml}
        ${needleHtml}
        <circle cx="${cx}" cy="${cy}" r="15" fill="#ffd23f" stroke="#14141a" stroke-width="3.5" />
      </svg>
    `;
  },

  _renderScoreboard(state) {
    if (state.mode === "coop") {
      return `
        <div class="sintonia-scoreboard coop">
          <div class="score-box active-cyan">
            <span class="mono text-muted" style="font-size:0.72rem;">COOPERATIVO • RODADA #${state.round_number}</span>
            <div class="score-val text-cyan">${state.scores.coop ?? 0} <span style="font-size:0.85rem;">PTS</span></div>
          </div>
        </div>
      `;
    }

    const activeA = state.active_team === "A";
    const activeB = state.active_team === "B";
    return `
      <div class="sintonia-scoreboard">
        <div class="score-box ${activeA ? "active-cyan" : ""}">
          <span class="mono" style="font-size:0.74rem;color:var(--cyan);">TIME CIANO ${activeA ? "●" : ""}</span>
          <div class="score-val text-cyan">${state.scores.A ?? 0}</div>
        </div>
        <div class="score-round mono text-muted">R#${state.round_number}</div>
        <div class="score-box ${activeB ? "active-pink" : ""}">
          <span class="mono" style="font-size:0.74rem;color:var(--pink);">TIME MAGENTA ${activeB ? "●" : ""}</span>
          <div class="score-val text-pink">${state.scores.B ?? 0}</div>
        </div>
      </div>
    `;
  },

  _renderConcepts(pair) {
    return `
      <div class="sintonia-concepts">
        <div class="concept-card left">
          <span class="mono text-cyan" style="font-size:0.7rem;">◀ ESQUERDA</span>
          <div class="concept-text">${window.escapeHtml(pair.left)}</div>
        </div>
        <div class="concept-card right">
          <span class="mono text-pink" style="font-size:0.7rem;">DIREITA ▶</span>
          <div class="concept-text">${window.escapeHtml(pair.right)}</div>
        </div>
      </div>
    `;
  },

  render(container, data, send) {
    const { room, match, you } = data;
    const state = match.state;
    const isScreen = Boolean(you.is_screen);
    const hasOnlineScreen = room.members.some((m) => m.is_connected && m.is_screen);
    const isBoardController = isScreen || (!hasOnlineScreen && (state.is_my_team_turn || you.is_host));

    const scoreboardHtml = this._renderScoreboard(state);
    const conceptsHtml = this._renderConcepts(state.pair);

    // =========================================================================
    // VIEW A: MODO TELA (TV / MONITOR) — onde os times fazem as ações no dial
    // (ou fallback interativo quando não há nenhuma Tela conectada)
    // =========================================================================
    if (isScreen || (!state.is_psychic && isBoardController)) {
      const teamAccent = state.active_team === "B" ? "text-pink" : "text-cyan";
      let phaseContentHtml = "";

      if (state.phase === "psychic_peek") {
        phaseContentHtml = `
          <div class="cyber-panel" style="text-align:center;">
            <span class="badge ${state.active_team === "B" ? "badge-pink" : "badge-cyan"} mono">
              ${isScreen ? "📺 MODO TELA • " : ""}VEZ: ${window.escapeHtml(state.active_team_name)}
            </span>
            <h3 style="margin-top:12px;">PSÍQUICO: <span class="${teamAccent}">${window.escapeHtml(state.psychic_name)}</span></h3>
            <p class="text-muted" style="margin:6px 0 16px;">O Psíquico está vendo o alvo secreto no celular para dar a dica.</p>
            ${this._renderDialSvg({ target: null, dial: 50, showTarget: false, showNeedle: false, interactive: false })}
            ${conceptsHtml}
            <div style="margin-top:14px;display:flex;justify-content:center;gap:8px;flex-wrap:wrap;">
              ${you.is_host ? `<button id="sin-reroll" class="btn btn-yellow btn-sm">🎲 Novo Par</button>` : ""}
              <button id="sin-unlock-dial" class="btn btn-primary">LIBERAR PONTEIRO ▸</button>
            </div>
          </div>
        `;
      } else if (state.phase === "guessing") {
        phaseContentHtml = `
          <div class="cyber-panel" style="text-align:center;">
            <span class="badge ${state.active_team === "B" ? "badge-pink" : "badge-cyan"} mono">
              ${window.escapeHtml(state.active_team_name)} • PSÍQUICO: ${window.escapeHtml(state.psychic_name)}
            </span>
            <h3 style="margin:8px 0 6px;">GIRE O PONTEIRO</h3>
            ${this._renderDialSvg({ target: null, dial: state.dial, showTarget: false, showNeedle: true, interactive: true })}
            ${conceptsHtml}

            <div class="sintonia-dial-controls">
              <input id="sin-dial-slider" type="range" min="0" max="100" value="${state.dial}" class="cyber-slider" />
              <div class="sintonia-fine-btns">
                <button class="btn btn-ghost btn-sm" data-nudge="-5">-5</button>
                <button class="btn btn-ghost btn-sm" data-nudge="-1">-1</button>
                <span id="sin-dial-readout" class="mono text-cyan" style="min-width:46px;">${state.dial}%</span>
                <button class="btn btn-ghost btn-sm" data-nudge="1">+1</button>
                <button class="btn btn-ghost btn-sm" data-nudge="5">+5</button>
              </div>
              <button id="sin-reveal" class="btn btn-pink btn-lg btn-block" style="margin-top:10px;">
                🔒 TRAVAR E REVELAR
              </button>
            </div>
          </div>
        `;
      } else if (state.phase === "revealed") {
        const pts = state.last_points ?? 0;
        const ptsColor = pts === 4 ? "text-yellow" : pts === 3 ? "text-cyan" : pts === 2 ? "text-pink" : "text-red";
        const ptsLabel =
          pts === 4 ? "🎯 NA MOSCA! +4 PONTOS"
          : pts === 3 ? "🔥 MUITO PERTO! +3 PONTOS"
          : pts === 2 ? "✔ NA BORDA! +2 PONTOS"
          : "✕ PASSOU LONGE! 0 PONTOS";

        phaseContentHtml = `
          <div class="cyber-panel" style="text-align:center;">
            <h2 class="${ptsColor}" style="margin-bottom:8px;">${ptsLabel}</h2>
            ${this._renderDialSvg({ target: state.target, dial: state.dial, showTarget: true, showNeedle: true, interactive: false })}
            ${conceptsHtml}
            <button id="sin-next-round" class="btn btn-green btn-lg btn-block" style="margin-top:16px;">
              PRÓXIMA RODADA ▸
            </button>
          </div>
        `;
      }

      container.innerHTML = `
        <div class="${isScreen ? "screen-stage" : ""}">
          ${scoreboardHtml}
          ${phaseContentHtml}
        </div>
      `;

      this._bindBoardEvents(container, state, send);
      return;
    }

    // =========================================================================
    // VIEW B: CELULAR DO PSÍQUICO (durante psychic_peek) — vê o alvo secreto!
    // =========================================================================
    if (state.is_psychic && state.phase === "psychic_peek") {
      container.innerHTML = `
        ${scoreboardHtml}
        <div class="cyber-panel" style="text-align:center;">
          <span class="badge badge-yellow mono">🧠 VOCÊ É O PSÍQUICO</span>
          <p class="text-muted" style="margin:8px 0 12px;">Fale uma única dica que represente a posição do centro amarelo.</p>

          <div id="sin-secret-dial-wrap" class="secret-dial-wrap" title="Toque para ocultar ou mostrar">
            ${
              window._sintoniaHideTarget
                ? `<div class="queue-empty" style="padding:48px 16px;">
                    <div class="secret-masked">ALVO OCULTO</div>
                    <span class="mono text-muted" style="font-size:0.75rem;">Toque para mostrar</span>
                  </div>`
                : this._renderDialSvg({ target: state.target, dial: 50, showTarget: true, showNeedle: false, interactive: false })
            }
          </div>

          ${conceptsHtml}

          <div style="display:flex;gap:8px;margin-top:14px;flex-wrap:wrap;">
            <button id="sin-reroll" class="btn btn-yellow" style="flex:1;">🎲 NOVO PAR</button>
            <button id="sin-hide-target" class="btn btn-primary" style="flex:2;">🙈 ESCONDER E LIBERAR ▸</button>
          </div>
        </div>
      `;

      container.querySelector("#sin-secret-dial-wrap")?.addEventListener("click", () => {
        window._sintoniaHideTarget = !window._sintoniaHideTarget;
        this.render(container, data, send);
      });
      container.querySelector("#sin-reroll")?.addEventListener("click", () => {
        send({ type: "game_action", action: "reroll_pair", payload: {} });
      });
      container.querySelector("#sin-hide-target")?.addEventListener("click", () => {
        window._sintoniaHideTarget = false;
        send({ type: "game_action", action: "hide_target", payload: {} });
      });
      return;
    }

    // =========================================================================
    // VIEW C: CELULAR DOS DEMAIS JOGADORES (minimalista: seu time + pontuação)
    // =========================================================================
    const myTeamColor = state.my_team === "B" ? "badge-pink" : "badge-cyan";
    let statusTitle = "";
    let statusSub = "";
    let statusClass = "";

    if (state.phase === "revealed") {
      const pts = state.last_points ?? 0;
      statusTitle = `+${pts} PONTO${pts === 1 ? "" : "S"} PARA ${state.active_team_name.toUpperCase()}`;
      statusSub = "Olhe o resultado na Tela.";
      statusClass = pts >= 3 ? "text-green" : pts === 2 ? "text-yellow" : "text-red";
    } else if (state.is_psychic) {
      statusTitle = "🧠 VOCÊ É O PSÍQUICO";
      statusSub = "Aguarde seu time posicionar o ponteiro na Tela.";
      statusClass = "text-yellow";
    } else if (state.is_my_team_turn) {
      statusTitle = state.phase === "psychic_peek"
        ? `⚡ SEU TIME VAI JOGAR!`
        : `⚡ É A VEZ DO SEU TIME!`;
      statusSub = state.phase === "psychic_peek"
        ? `Aguardando a dica de ${state.psychic_name}...`
        : "Debatam e girem o ponteiro na Tela!";
      statusClass = state.my_team === "B" ? "text-pink" : "text-cyan";
    } else {
      statusTitle = `⏳ VEZ DO ${state.active_team_name.toUpperCase()}`;
      statusSub = `Psíquico da rodada: ${state.psychic_name}`;
      statusClass = "text-muted";
    }

    container.innerHTML = `
      ${scoreboardHtml}
      <div class="cyber-panel" style="text-align:center;padding:28px 18px;">
        ${
          state.my_team_name
            ? `<span class="badge ${myTeamColor} mono">SEU TIME: ${window.escapeHtml(state.my_team_name)}</span>`
            : `<span class="badge badge-cyan mono">ESPECTADOR</span>`
        }
        <h2 class="${statusClass}" style="margin-top:14px;">${window.escapeHtml(statusTitle)}</h2>
        <p class="text-muted" style="margin-top:8px;">${window.escapeHtml(statusSub)}</p>
        <div style="margin-top:18px;">${conceptsHtml}</div>
        ${
          you.is_host && state.phase === "revealed"
            ? `<button id="sin-next-round" class="btn btn-green btn-block" style="margin-top:16px;">PRÓXIMA RODADA ▸</button>`
            : ""
        }
      </div>
    `;

    container.querySelector("#sin-next-round")?.addEventListener("click", () => {
      send({ type: "game_action", action: "next_round", payload: {} });
    });
  },

  _bindBoardEvents(container, state, send) {
    container.querySelector("#sin-reroll")?.addEventListener("click", () => {
      send({ type: "game_action", action: "reroll_pair", payload: {} });
    });

    container.querySelector("#sin-unlock-dial")?.addEventListener("click", () => {
      send({ type: "game_action", action: "hide_target", payload: {} });
    });

    const slider = container.querySelector("#sin-dial-slider");
    const readout = container.querySelector("#sin-dial-readout");
    const svg = container.querySelector("#sintonia-svg");

    let lastSentAt = 0;
    const updateLocalNeedle = (val) => {
      const clamped = Math.max(0, Math.min(100, Math.round(val)));
      if (slider) slider.value = clamped;
      if (readout) readout.textContent = `${clamped}%`;
      const rad = this._valToRad(clamped);
      const nx = (200 + 166 * Math.cos(rad)).toFixed(2);
      const ny = (200 - 166 * Math.sin(rad)).toFixed(2);
      const line = container.querySelector("#sintonia-needle-line");
      const tip = container.querySelector("#sintonia-needle-tip");
      if (line) {
        line.setAttribute("x2", nx);
        line.setAttribute("y2", ny);
      }
      if (tip) {
        tip.setAttribute("cx", nx);
        tip.setAttribute("cy", ny);
      }
      if (window.MangueFX) window.MangueFX.tick();
      return clamped;
    };

    const emitDial = (val, force = false) => {
      const now = Date.now();
      if (force || now - lastSentAt > 90) {
        lastSentAt = now;
        send({ type: "game_action", action: "set_dial", payload: { dial: val } });
      }
    };

    if (slider) {
      slider.addEventListener("input", () => {
        const v = updateLocalNeedle(Number(slider.value));
        emitDial(v, false);
      });
      slider.addEventListener("change", () => {
        const v = updateLocalNeedle(Number(slider.value));
        emitDial(v, true);
      });
    }

    if (svg && state.phase === "guessing") {
      let dragging = false;
      const calcFromPointer = (ev) => {
        const rect = svg.getBoundingClientRect();
        const x = ((ev.clientX - rect.left) / rect.width) * 400;
        const y = ((ev.clientY - rect.top) / rect.height) * 220;
        const dx = x - 200;
        const dy = Math.max(0, 200 - y);
        const angle = Math.atan2(dy, dx); // 0 right .. PI left
        return (1 - angle / Math.PI) * 100;
      };

      svg.addEventListener("pointerdown", (ev) => {
        dragging = true;
        svg.setPointerCapture(ev.pointerId);
        const v = updateLocalNeedle(calcFromPointer(ev));
        emitDial(v, true);
      });
      svg.addEventListener("pointermove", (ev) => {
        if (!dragging) return;
        const v = updateLocalNeedle(calcFromPointer(ev));
        emitDial(v, false);
      });
      svg.addEventListener("pointerup", (ev) => {
        if (!dragging) return;
        dragging = false;
        const v = updateLocalNeedle(calcFromPointer(ev));
        emitDial(v, true);
      });
    }

    container.querySelectorAll("[data-nudge]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const delta = Number(btn.dataset.nudge);
        const current = slider ? Number(slider.value) : state.dial;
        const next = updateLocalNeedle(current + delta);
        emitDial(next, true);
      });
    });

    container.querySelector("#sin-reveal")?.addEventListener("click", () => {
      send({ type: "game_action", action: "reveal", payload: {} });
    });

    container.querySelector("#sin-next-round")?.addEventListener("click", () => {
      send({ type: "game_action", action: "next_round", payload: {} });
    });

    this._triggerFeedback(state, container);
  },
};
