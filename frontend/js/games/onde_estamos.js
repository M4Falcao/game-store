window._oeHideSecret = false;
window._oeCrossed = {};
window._oeSpyGuessMode = false;
window._oeFxPrev = null;
window._oeTimerInterval = null;

window.OndeEstamosGameView = {
  _fmtTime(sec) {
    const s = Math.max(0, Math.floor(sec));
    const m = Math.floor(s / 60);
    const r = s % 60;
    return `${String(m).padStart(2, "0")}:${String(r).padStart(2, "0")}`;
  },

  _triggerFeedback(state, playerMap) {
    const FX = window.MangueFX;
    if (!FX) return;
    const prev = window._oeFxPrev;
    window._oeFxPrev = {
      round: state.round_number,
      phase: state.phase,
    };
    if (!prev) return;

    if (state.round_number !== prev.round) {
      window._oeCrossed = {};
      window._oeSpyGuessMode = false;
      FX.swoosh();
      return;
    }
    if (state.phase === "voting" && prev.phase !== "voting") {
      FX.showSplash({
        icon: "🚨",
        title: "HORA DA ACUSAÇÃO!",
        subtitle: "Votem em quem vocês acham que é o Espião!",
        tone: "pink",
        sound: "drumroll",
        holdMs: 1150,
      });
      return;
    }
    if (state.phase === "finished" && prev.phase !== "finished") {
      const localsWon = state.winner === "locals";
      const spies = (state.spy_ids || []).map((id) => playerMap[id]?.name || "?").join(" & ");
      FX.showCardReveal({
        eyebrow: "O ESPIÃO ERA",
        value: `🕵️ ${spies}`,
        subtitle: `${state.location_icon || "🗺️"} Local: ${state.location} • ${localsWon ? "GRUPO VENCEU!" : "ESPIÃO VENCEU!"}`,
        tone: localsWon ? "green" : "pink",
        onFlipSound: localsWon ? "victory" : "defeat",
        confetti: localsWon,
        flash: localsWon ? "green" : "red",
        suspenseMs: 620,
      });
    }
  },

  render(container, data, send) {
    if (window._oeTimerInterval) {
      clearInterval(window._oeTimerInterval);
      window._oeTimerInterval = null;
    }

    const { match, you } = data;
    const state = match.state;
    const isScreen = Boolean(you.is_screen);
    const playerMap = {};
    state.players.forEach((p) => {
      playerMap[p.id] = p;
    });

    const isPlaying = state.phase === "playing";
    const isVoting = state.phase === "voting";
    const isFinished = state.phase === "finished";
    const starterName = playerMap[state.starter_id]?.name || "---";

    // 1. Secret Card (hidden on Screen Mode)
    let topCardHtml = "";
    if (isScreen) {
      topCardHtml = `
        <div class="screen-banner">
          <div>
            <span class="badge badge-cyan mono">📺 MODO TELA • RODADA #${state.round_number}</span>
            <strong style="margin-left:10px;">Começa perguntando: ${window.escapeHtml(starterName)}</strong>
          </div>
          <div id="oe-timer" class="oe-timer-pill mono">⏱ ${this._fmtTime(state.remaining_sec)}</div>
        </div>
      `;
    } else if (state.is_participant) {
      const isSpy = state.is_spy;
      topCardHtml = `
        <div class="secret-card ${!window._oeHideSecret && isSpy ? "role-spy" : ""}" id="oe-toggle-secret" style="margin-bottom:14px;" title="Toque para ocultar ou mostrar">
          <div>
            <span class="eyebrow mono">SUA IDENTIDADE SECRETA • RODADA #${state.round_number}</span>
            ${
              window._oeHideSecret
                ? `<div class="secret-masked">OCULTO</div>`
                : isSpy
                  ? `<h2 class="text-pink" style="margin-top:2px;">🕵️ VOCÊ É O ESPIÃO!</h2>
                     <p class="text-muted" style="font-size:0.86rem;margin-top:2px;">Descubra o local pelas perguntas sem dar bandeira.</p>`
                  : `<h2 class="text-cyan" style="margin-top:2px;">${state.location_icon || "🗺️"} ${window.escapeHtml(state.location)}</h2>
                     <p class="mono" style="font-size:0.85rem;font-weight:700;margin-top:4px;">Papel: <span class="text-yellow">${window.escapeHtml(state.my_role)}</span></p>`
            }
          </div>
          <div style="text-align:right;display:flex;flex-direction:column;align-items:flex-end;gap:6px;">
            <div id="oe-timer" class="oe-timer-pill mono">⏱ ${this._fmtTime(state.remaining_sec)}</div>
            <span class="secret-tap-hint">${window._oeHideSecret ? "👁 MOSTRAR" : "🙈 OCULTAR"}</span>
          </div>
        </div>
      `;
    }

    // 2. Result Banner
    let resultHtml = "";
    if (isFinished) {
      const localsWon = state.winner === "locals";
      const spyNames = (state.spy_ids || []).map((id) => playerMap[id]?.name || "?").join(", ");
      resultHtml = `
        <div class="result-banner ${localsWon ? "" : "defeat"}">
          <h2 class="${localsWon ? "text-green" : "text-pink"}">
            ${localsWon ? "🏆 O GRUPO DESCOBRIU O ESPIÃO!" : "🕵️ O ESPIÃO VENCEU!"}
          </h2>
          <p style="margin-top:6px;font-weight:700;">${window.escapeHtml(state.win_reason)}</p>
          <p class="mono" style="margin-top:6px;font-size:0.86rem;">
            Local: <strong>${state.location_icon || ""} ${window.escapeHtml(state.location)}</strong> • Espião: <strong class="text-pink">${window.escapeHtml(spyNames)}</strong>
          </p>
          ${
            you.is_host
              ? `<button id="oe-new-round" class="btn btn-green" style="margin-top:14px;">NOVA RODADA ▸</button>`
              : `<p class="text-muted mono" style="margin-top:10px;font-size:0.8rem;">Aguardando o Mestre...</p>`
          }
        </div>
      `;
    }

    // 3. Action Controls (Playing / Voting)
    let actionPanelHtml = "";
    if (isPlaying) {
      actionPanelHtml = `
        <div class="cyber-panel" style="margin-bottom:14px;display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;">
          <div>
            <span class="eyebrow mono" style="margin:0;">DEBATE EM ANDAMENTO</span>
            <p style="font-size:0.94rem;font-weight:600;margin-top:2px;">
              <strong>${window.escapeHtml(starterName)}</strong> faz a primeira pergunta!
            </p>
          </div>
          <div style="display:flex;gap:8px;flex-wrap:wrap;">
            ${
              state.is_spy && !isScreen
                ? `<button id="oe-toggle-guess" class="btn ${window._oeSpyGuessMode ? "btn-pink" : "btn-yellow"} btn-sm">
                    🎯 ${window._oeSpyGuessMode ? "Cancelar Chute" : "Chutar Local"}
                  </button>`
                : ""
            }
            <button id="oe-start-vote" class="btn btn-pink btn-sm">🚨 Acusar / Votar</button>
          </div>
        </div>
      `;
    } else if (isVoting) {
      const voteCards = state.players
        .map((p) => {
          const isMine = state.my_vote === p.id;
          return `
            <div class="agent-card ${!isScreen && state.is_participant ? "selectable" : ""} ${isMine ? "selected" : ""}" data-oe-vote="${p.id}">
              <div class="player-name">${window.escapeHtml(p.name)}</div>
              ${isMine ? '<span class="badge badge-yellow" style="margin-top:6px;">SEU VOTO</span>' : ""}
            </div>
          `;
        })
        .join("");

      actionPanelHtml = `
        <div class="cyber-panel accent-pink" style="margin-bottom:14px;">
          <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;">
            <div>
              <span class="eyebrow mono" style="margin:0;">VOTAÇÃO (${state.votes_count}/${state.players.length})</span>
              <h3>QUEM É O ESPIÃO?</h3>
            </div>
            ${
              you.is_host
                ? `<button id="oe-finish-vote" class="btn btn-primary btn-sm">Encerrar Votação ▸</button>`
                : ""
            }
          </div>
          <div class="agents-grid">${voteCards}</div>
        </div>
      `;
    }

    // 4. Locations Reference Grid (tap to cross out locally, or guess if Spy in guess mode!)
    const locGridHtml = (state.all_locations || [])
      .map((loc) => {
        const crossed = Boolean(window._oeCrossed[loc.name]);
        const isAnswer = isFinished && loc.name === state.location;
        return `
          <button
            type="button"
            class="oe-loc-tile ${crossed ? "crossed" : ""} ${isAnswer ? "is-answer" : ""} ${window._oeSpyGuessMode ? "guess-mode" : ""}"
            data-oe-loc="${window.escapeHtml(loc.name)}"
          >
            <span>${loc.icon}</span>
            <span>${window.escapeHtml(loc.name)}</span>
          </button>
        `;
      })
      .join("");

    container.innerHTML = `
      <div class="${isScreen ? "screen-stage" : ""}">
        ${topCardHtml}
        ${resultHtml}
        ${actionPanelHtml}

        <div class="cyber-panel">
          <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:10px;flex-wrap:wrap;">
            <span class="eyebrow mono" style="margin:0;">
              ${
                window._oeSpyGuessMode
                  ? "🎯 TOQUE NO LOCAL QUE VOCÊ ACHA QUE É A RESPOSTA!"
                  : "LOCAIS POSSÍVEIS (TOQUE PARA RISCAR)"
              }
            </span>
          </div>
          <div class="oe-loc-grid">${locGridHtml}</div>
        </div>
      </div>
    `;

    // Live local countdown tick
    if (isPlaying && state.remaining_sec > 0) {
      let rem = state.remaining_sec;
      window._oeTimerInterval = setInterval(() => {
        rem = Math.max(0, rem - 1);
        const el = container.querySelector("#oe-timer");
        if (el) el.textContent = `⏱ ${this._fmtTime(rem)}`;
        if (rem <= 5 && rem > 0 && window.MangueFX) window.MangueFX.tick();
        if (rem === 0) {
          if (window.MangueFX) window.MangueFX.bluffAlert();
          clearInterval(window._oeTimerInterval);
          window._oeTimerInterval = null;
        }
      }, 1000);
    }

    // Bind events
    container.querySelector("#oe-toggle-secret")?.addEventListener("click", () => {
      window._oeHideSecret = !window._oeHideSecret;
      this.render(container, data, send);
    });

    container.querySelector("#oe-toggle-guess")?.addEventListener("click", () => {
      window._oeSpyGuessMode = !window._oeSpyGuessMode;
      this.render(container, data, send);
    });

    container.querySelector("#oe-start-vote")?.addEventListener("click", () => {
      send({ type: "game_action", action: "start_voting", payload: {} });
    });

    container.querySelector("#oe-finish-vote")?.addEventListener("click", () => {
      send({ type: "game_action", action: "finish_voting", payload: {} });
    });

    container.querySelector("#oe-new-round")?.addEventListener("click", () => {
      send({ type: "game_action", action: "new_round", payload: {} });
    });

    container.querySelectorAll("[data-oe-vote]").forEach((el) => {
      if (isScreen || !state.is_participant) return;
      el.addEventListener("click", () => {
        send({ type: "game_action", action: "cast_vote", payload: { suspect_id: el.dataset.oeVote } });
      });
    });

    container.querySelectorAll("[data-oe-loc]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const locName = btn.dataset.oeLoc;
        if (window._oeSpyGuessMode && state.is_spy && !isFinished) {
          if (confirm(`Chutar "${locName}" como o local secreto?`)) {
            window._oeSpyGuessMode = false;
            send({ type: "game_action", action: "spy_guess", payload: { location: locName } });
          }
          return;
        }
        window._oeCrossed[locName] = !window._oeCrossed[locName];
        btn.classList.toggle("crossed", Boolean(window._oeCrossed[locName]));
      });
    });

    this._triggerFeedback(state, playerMap);
  },
};
