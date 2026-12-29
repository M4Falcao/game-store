window._iaHideWord = false;
window._iaTimerInterval = null;

window.ImagemAcaoGameView = {
  _clearTimer() {
    if (window._iaTimerInterval) {
      clearInterval(window._iaTimerInterval);
      window._iaTimerInterval = null;
    }
  },

  _formatTime(sec) {
    const s = Math.max(0, Math.floor(sec));
    const mm = String(Math.floor(s / 60)).padStart(2, "0");
    const ss = String(s % 60).padStart(2, "0");
    return `${mm}:${ss}`;
  },

  _renderScoreboard(state) {
    if (state.mode === "teams") {
      const activeA = state.active_team === "A";
      const activeB = state.active_team === "B";
      return `
        <div class="sintonia-scoreboard">
          <div class="score-box ${activeA ? "active-cyan" : ""}">
            <span class="mono" style="font-size:0.74rem;color:var(--cyan);">TIME CIANO ${activeA ? "●" : ""}</span>
            <div class="score-val text-cyan">${state.scores.A ?? 0}<span class="text-muted" style="font-size:0.8rem;">/${state.target_score}</span></div>
          </div>
          <div class="score-round mono text-muted">R#${state.round_number}</div>
          <div class="score-box ${activeB ? "active-pink" : ""}">
            <span class="mono" style="font-size:0.74rem;color:var(--pink);">TIME MAGENTA ${activeB ? "●" : ""}</span>
            <div class="score-val text-pink">${state.scores.B ?? 0}<span class="text-muted" style="font-size:0.8rem;">/${state.target_score}</span></div>
          </div>
        </div>
      `;
    }

    const pills = state.players
      .map((p) => {
        const sc = state.scores[p.id] ?? 0;
        const active = p.id === state.actor_id;
        return `
          <span class="af-player-chip ${active ? "active" : ""}" style="${active ? "border-color:var(--green);" : ""}">
            <span>${window.escapeHtml(p.name)}</span>
            <strong class="text-cyan mono">${sc}/${state.target_score}</strong>
          </span>
        `;
      })
      .join("");

    return `
      <div class="cyber-panel" style="margin-bottom:14px;padding:12px 14px;">
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;">
          <span class="eyebrow mono" style="margin:0;">PLACAR INDIVIDUAL (META ${state.target_score})</span>
          <span class="mono text-muted" style="font-size:0.75rem;">R#${state.round_number}</span>
        </div>
        <div class="af-roster" style="margin-top:0;">${pills}</div>
      </div>
    `;
  },

  render(container, data, send) {
    this._clearTimer();
    const { match, you } = data;
    const state = match.state;
    const isScreen = Boolean(you.is_screen);
    const isActor = Boolean(state.is_actor) && !isScreen;
    const canControl = isActor || you.is_host || isScreen;

    const scoreboardHtml = this._renderScoreboard(state);
    const teamColorClass = state.active_team === "B" ? "text-pink" : "text-cyan";
    const teamBadgeClass = state.active_team === "B" ? "badge-pink" : "badge-cyan";

    let stageHtml = "";

    if (state.phase === "finished") {
      stageHtml = `
        <div class="result-banner">
          <h2 class="text-yellow">🏆 ${window.escapeHtml(state.winner || "")} VENCEU!</h2>
          <p style="margin-top:6px;">Última palavra: <strong class="text-cyan">${window.escapeHtml(state.word || "")}</strong></p>
          ${
            you.is_host
              ? `<button id="ia-back-lobby" class="btn btn-primary" style="margin-top:14px;">VOLTAR AO LOBBY ▸</button>`
              : ""
          }
        </div>
      `;
    } else if (state.phase === "turn_result") {
      const ok = state.last_outcome === "correct";
      stageHtml = `
        <div class="result-banner ${ok ? "" : "defeat"}">
          <h2 class="${ok ? "text-green" : "text-red"}">
            ${ok ? "✔ ACERTARAM! (+1 PONTO)" : "⏱ TEMPO ESGOTADO! (0 PTS)"}
          </h2>
          <p class="mono" style="margin-top:8px;font-size:1.15rem;">
            <span class="text-muted">${window.escapeHtml(state.category)}:</span>
            <strong class="text-yellow">${window.escapeHtml(state.word || "")}</strong>
          </p>
          ${
            canControl
              ? `<button id="ia-next-turn" class="btn btn-primary btn-lg" style="margin-top:16px;">PRÓXIMO MÍMICO ▸</button>`
              : `<p class="text-muted mono" style="margin-top:10px;font-size:0.8rem;">Aguardando próxima rodada...</p>`
          }
        </div>
      `;
    } else {
      // Phase: ready OR acting
      const isActing = state.phase === "acting";
      const initRem = isActing ? state.remaining_seconds : state.duration;
      const timerPct = Math.max(0, Math.min(100, Math.round((initRem / state.duration) * 100)));

      const timerBlockHtml = `
        <div class="ia-timer-box ${isActing && initRem <= 10 ? "urgent" : ""}" id="ia-timer-box">
          <div class="ia-timer-digits" id="ia-timer-val">${this._formatTime(initRem)}</div>
          <div class="ia-timer-track">
            <div class="ia-timer-fill" id="ia-timer-bar" style="width:${timerPct}%;"></div>
          </div>
        </div>
      `;

      if (isActor) {
        const opts = state.card_options || [];
        const selIdx = state.selected_index ?? 0;

        const optionsListHtml = window._iaHideWord
          ? `
            <div class="secret-card" id="ia-toggle-word" style="margin:14px 0;" title="Toque para mostrar as 5 palavras">
              <div style="text-align:left;">
                <span class="eyebrow mono">CARTA SECRETA (5 PALAVRAS)</span>
                <div class="secret-masked">OCULTO</div>
              </div>
              <span class="secret-tap-hint">👁 MOSTRAR</span>
            </div>
          `
          : `
            <div class="ia-card-options" style="margin:14px 0;">
              <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;">
                <span class="eyebrow mono" style="margin:0;">ESCOLHA 1 DAS 5 PALAVRAS:</span>
                <button type="button" id="ia-toggle-word" class="btn btn-ghost btn-sm">🙈 Ocultar</button>
              </div>
              <div class="ia-options-stack">
                ${opts
                  .map((opt) => {
                    const isSel = opt.index === selIdx;
                    return `
                      <button type="button" class="ia-opt-row ${isSel ? "selected" : ""}" data-ia-opt="${opt.index}">
                        <span class="badge ${isSel ? "badge-yellow" : "badge-cyan"} mono">${opt.icon || "🎲"} ${window.escapeHtml(opt.category)}</span>
                        <span class="ia-opt-word">${window.escapeHtml(opt.word)}</span>
                        <span class="mono" style="font-size:0.8rem;font-weight:800;">${isSel ? "✔" : ""}</span>
                      </button>
                    `;
                  })
                  .join("")}
              </div>
            </div>
          `;

        stageHtml = `
          <div class="cyber-panel" style="text-align:center;">
            <span class="badge badge-green mono">🎭 VOCÊ É O MÍMICO</span>

            ${optionsListHtml}

            ${timerBlockHtml}

            ${
              !isActing
                ? `
                  <div class="vote-buttons-row" style="margin-top:14px;">
                    <button id="ia-reroll" class="btn btn-yellow btn-lg">🎲 NOVAS 5 PALAVRAS</button>
                    <button id="ia-start-timer" class="btn btn-green btn-lg">▶ VALENDO (${state.duration}s)</button>
                  </div>
                `
                : `
                  <div class="vote-buttons-row" style="margin-top:14px;">
                    <button id="ia-correct" class="btn btn-green btn-lg">✔ ACERTARAM! (+1)</button>
                    <button id="ia-missed" class="btn btn-danger btn-lg">✕ NÃO ACERTARAM</button>
                  </div>
                  <button id="ia-reroll" class="btn btn-ghost btn-sm" style="margin-top:10px;">🎲 Sortear Outra Carta</button>
                `
            }
          </div>
        `;
      } else {
        // Screen (TV) OR other players' phones — NEVER shows the secret word!
        let turnHeadline = "";
        if (isScreen) {
          turnHeadline = isActing ? "FAZENDO MÍMICA AGORA!" : "PREPARANDO A MÍMICA...";
        } else if (state.mode === "teams") {
          turnHeadline = state.is_my_team_turn
            ? "⚡ ADIVINHE A MÍMICA DO SEU TIME!"
            : `⏳ VEZ DO ${state.active_team_name.toUpperCase()}`;
        } else {
          turnHeadline = "⚡ ADIVINHE A MÍMICA!";
        }

        stageHtml = `
          <div class="cyber-panel" style="text-align:center;padding:24px 18px;">
            <div style="display:flex;justify-content:center;gap:8px;flex-wrap:wrap;margin-bottom:10px;">
              ${isScreen ? '<span class="badge badge-cyan mono">📺 MODO TELA</span>' : ""}
              <span class="badge ${teamBadgeClass} mono">${window.escapeHtml(state.active_team_name)}</span>
              <span class="badge badge-yellow mono">CATEGORIA: ${window.escapeHtml(state.category)}</span>
            </div>

            <h3 style="margin-top:6px;">MÍMICO: <span class="${teamColorClass}">${window.escapeHtml(state.actor_name)}</span></h3>
            <p class="text-muted" style="margin:6px 0 16px;">${window.escapeHtml(turnHeadline)}</p>

            ${timerBlockHtml}

            ${
              (you.is_host || isScreen) && !isActing
                ? `<button id="ia-start-timer" class="btn btn-green btn-lg" style="margin-top:16px;">▶ INICIAR TEMPO (${state.duration}s)</button>`
                : ""
            }
            ${
              (you.is_host || isScreen) && isActing
                ? `
                  <div class="vote-buttons-row" style="margin-top:16px;">
                    <button id="ia-correct" class="btn btn-green btn-lg">✔ ACERTARAM! (+1)</button>
                    <button id="ia-missed" class="btn btn-danger btn-lg">✕ TEMPO / ERROU</button>
                  </div>
                `
                : ""
            }
          </div>
        `;
      }
    }

    container.innerHTML = `
      <div class="${isScreen ? "screen-stage" : ""}">
        ${scoreboardHtml}
        ${stageHtml}
      </div>
    `;

    // Start live synchronized countdown during acting phase
    if (state.phase === "acting" && state.timer_started_at) {
      const startEpochMs = state.timer_started_at * 1000;
      const durationSec = state.duration;

      const tick = () => {
        const elapsed = (Date.now() - startEpochMs) / 1000;
        const rem = Math.max(0, durationSec - elapsed);
        const valEl = container.querySelector("#ia-timer-val");
        const barEl = container.querySelector("#ia-timer-bar");
        const boxEl = container.querySelector("#ia-timer-box");
        if (!valEl) {
          this._clearTimer();
          return;
        }
        valEl.textContent = rem <= 0 ? "00:00" : this._formatTime(Math.ceil(rem));
        if (barEl) barEl.style.width = `${Math.max(0, Math.min(100, (rem / durationSec) * 100))}%`;
        if (boxEl) boxEl.classList.toggle("urgent", rem <= 10);
      };

      tick();
      window._iaTimerInterval = setInterval(tick, 250);
    }

    // Bind events
    container.querySelectorAll("[data-ia-opt]").forEach((btn) => {
      btn.addEventListener("click", () => {
        if (window.MangueFX) window.MangueFX.place();
        send({
          type: "game_action",
          action: "select_option",
          payload: { index: Number(btn.dataset.iaOpt) },
        });
      });
    });
    container.querySelector("#ia-toggle-word")?.addEventListener("click", () => {
      window._iaHideWord = !window._iaHideWord;
      this.render(container, data, send);
    });
    container.querySelector("#ia-reroll")?.addEventListener("click", () => {
      send({ type: "game_action", action: "reroll_card", payload: {} });
    });
    container.querySelector("#ia-start-timer")?.addEventListener("click", () => {
      send({ type: "game_action", action: "start_timer", payload: {} });
    });
    container.querySelector("#ia-correct")?.addEventListener("click", () => {
      send({ type: "game_action", action: "mark_correct", payload: {} });
    });
    container.querySelector("#ia-missed")?.addEventListener("click", () => {
      send({ type: "game_action", action: "mark_missed", payload: {} });
    });
    container.querySelector("#ia-next-turn")?.addEventListener("click", () => {
      window._iaHideWord = false;
      send({ type: "game_action", action: "next_turn", payload: {} });
    });
    container.querySelector("#ia-back-lobby")?.addEventListener("click", () => {
      send({ type: "end_match" });
    });
  },
};
