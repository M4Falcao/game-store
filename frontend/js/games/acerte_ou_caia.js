window._aocTimerInterval = null;
window._aocHideAnswer = false;
window._aocMusicEnabled = true;
window._aocFxPrev = null;

window.AcerteOuCaiaGameView = {
  _clearTimer() {
    if (window._aocTimerInterval) {
      clearInterval(window._aocTimerInterval);
      window._aocTimerInterval = null;
    }
    if (window.MangueFX && typeof window.MangueFX.stopTensionMusic === "function") {
      window.MangueFX.stopTensionMusic();
    }
  },

  _formatBrl(val) {
    const n = Math.max(0, Math.floor(Number(val) || 0));
    return `R$ ${n.toLocaleString("pt-BR")}`;
  },

  _formatTime(sec) {
    const s = Math.max(0, Math.ceil(sec));
    if (s >= 60) {
      const mm = String(Math.floor(s / 60)).padStart(2, "0");
      const ss = String(s % 60).padStart(2, "0");
      return `${mm}:${ss}`;
    }
    return `${s}s`;
  },

  _renderMaskedTiles(masked) {
    if (!masked) return "";
    const words = String(masked).split(" ");
    return words
      .map((word) => {
        const tiles = Array.from(word)
          .map((ch) => {
            const isBlank = ch === "_";
            return `<span class="aoc-tile ${isBlank ? "is-blank" : "is-revealed"}">${isBlank ? "&nbsp;" : window.escapeHtml(ch)}</span>`;
          })
          .join("");
        return `<div class="aoc-word">${tiles}</div>`;
      })
      .join("");
  },

  _triggerFeedback(state) {
    const FX = window.MangueFX;
    if (!FX) return;
    try {
      const qText = state.current_question?.question || "";
      const key = `${state.round_number}:${state.phase}:${state.eliminated_ids.length}:${state.pot}:${state.final_solved}:${qText}:${state.last_event}`;
      const prev = window._aocFxPrev;
      window._aocFxPrev = {
        key,
        phase: state.phase,
        elimCount: state.eliminated_ids.length,
        solved: state.final_solved,
        qText,
        lastEvent: state.last_event || "",
      };
      if (!prev || prev.key === key) return;

      if (state.phase === "finished" && prev.phase !== "finished") {
        const won = state.outcome === "won_final" || state.outcome === "took_half";
        if (!won && typeof FX.trapdoorFall === "function") FX.trapdoorFall();
        FX.showSplash({
          icon: won ? "🏆" : "🕳️",
          title: won ? this._formatBrl(state.final_prize) : "CAIU NO BURACO!",
          subtitle: state.last_event || "",
          tone: won ? "yellow" : "red",
          sound: won ? "victory" : "bustBoom",
          confetti: won,
          flash: won ? "yellow" : "red",
          holdMs: 1800,
        });
        return;
      }

      if (state.eliminated_ids.length > prev.elimCount) {
        if (typeof FX.trapdoorFall === "function") FX.trapdoorFall();
        else FX.bustBoom();
        if (typeof FX.screenFlash === "function") FX.screenFlash("red");
      } else if (state.phase === "coin_result" && prev.phase === "coin_pick") {
        if (typeof FX.coinFlip === "function") FX.coinFlip();
        const picked = state.coin?.picked;
        const side = picked ? state.coin[picked] : null;
        if (side && (side.kind === "bankrupt" || side.kind === "half")) {
          FX.bustBoom();
          if (typeof FX.screenFlash === "function") FX.screenFlash("red");
        } else {
          FX.revealOk();
          if (typeof FX.screenFlash === "function") FX.screenFlash("yellow");
        }
      } else if (
        (state.phase === "duel" || state.phase === "final_challenge") &&
        prev.qText &&
        qText &&
        qText !== prev.qText
      ) {
        if ((state.last_event || "").includes("trocada") || (state.last_event || "").includes("Pulou")) {
          if (typeof FX.swoosh === "function") FX.swoosh();
        } else if (state.last_answer_reveal?.ok) {
          FX.revealOk();
        }
      }
    } catch (err) {
      console.error("AcerteOuCaia FX error:", err);
    }
  },

  _renderStagePlatforms(state, avatarById, canPickOpponent) {
    const elimSet = new Set(state.eliminated_ids || []);
    return state.players
      .map((p) => {
        const isLeader = p.id === state.leader_id;
        const isChallenger = p.id === state.challenger_id;
        const isActive = p.id === state.active_player_id;
        const isOut = elimSet.has(p.id);
        const clickable = canPickOpponent && !isOut && !isLeader;

        let roleBadge = `<span class="badge badge-green">DE PÉ</span>`;
        if (isOut) roleBadge = `<span class="badge badge-red">🕳️ CAIU</span>`;
        else if (isLeader) roleBadge = `<span class="badge badge-yellow">👑 LÍDER</span>`;
        else if (isChallenger) roleBadge = `<span class="badge badge-pink">⚔️ DESAFIANTE</span>`;

        const cls = [
          "aoc-platform",
          isLeader ? "is-leader" : "",
          isChallenger ? "is-challenger" : "",
          isActive ? "is-answering" : "",
          isOut ? "is-out" : "",
          clickable ? "is-clickable" : "",
        ]
          .filter(Boolean)
          .join(" ");

        return `
          <button type="button" class="${cls}" ${clickable ? `data-aoc-pick="${p.id}"` : "disabled"}>
            <span class="aoc-plat-avatar">${isOut ? "🕳️" : window.escapeHtml(avatarById[p.id] || "🦊")}</span>
            <strong class="aoc-plat-name">${window.escapeHtml(p.name)}</strong>
            ${roleBadge}
          </button>
        `;
      })
      .join("");
  },

  render(container, data, send) {
    this._clearTimer();
    const { match, you, room } = data;
    const state = match.state;
    this._triggerFeedback(state);

    const isScreen = Boolean(you.is_screen);
    const isLeader = you.player_id === state.leader_id;
    const isAnswering = Boolean(state.is_answering) && !isScreen;
    const canPresent = !isScreen && !isAnswering && Boolean(state.secret_answer);
    const canLeadOrHost = (isLeader || you.is_host) && !isScreen;

    const avatarById = {};
    const nameById = {};
    (room.members || []).forEach((m) => {
      avatarById[m.id] = m.avatar || "🦊";
      nameById[m.id] = m.name;
    });
    state.players.forEach((p) => {
      nameById[p.id] = p.name;
    });

    const leaderName = nameById[state.leader_id] || "?";
    const activeName = nameById[state.active_player_id] || "?";

    const hudHtml = `
      <div class="aoc-hud cyber-panel">
        <div class="aoc-stat">
          <span class="eyebrow mono">👑 LÍDER</span>
          <strong>${window.escapeHtml(leaderName)}</strong>
        </div>
        <div class="aoc-stat">
          <span class="eyebrow mono">💰 PRÊMIO ACUMULADO</span>
          <strong class="mono text-green">${this._formatBrl(state.pot)}</strong>
        </div>
        <div class="aoc-stat">
          <span class="eyebrow mono">DE PÉ</span>
          <strong class="mono">${state.standing_ids.length}/${state.players.length}</strong>
        </div>
      </div>
    `;

    let mainStageHtml = "";

    if (state.phase === "choose_opponent") {
      mainStageHtml = `
        <div class="cyber-panel aoc-stage-card">
          <span class="eyebrow mono">ESCOLHA O DUELO</span>
          <h2>👑 ${window.escapeHtml(leaderName)}, escolha quem vai encarar!</h2>
          <p class="text-muted" style="margin-top:6px;">
            ${canLeadOrHost ? "Toque em um jogador de pé abaixo para iniciar o duelo." : "Aguardando o Líder escolher o próximo adversário..."}
          </p>
        </div>
      `;
    } else if (state.phase === "duel" || state.phase === "final_challenge") {
      const q = state.current_question || {};
      const isFinal = state.phase === "final_challenge";
      const lastRev = state.last_answer_reveal;
      const lastRevHtml = lastRev
        ? `<div class="aoc-last-reveal ${lastRev.ok ? "ok" : "bad"} mono">
            ${lastRev.ok ? "✅" : "🕳️"} ${window.escapeHtml(lastRev.player_name)}: <strong>${window.escapeHtml(lastRev.answer)}</strong>
          </div>`
        : "";

      const presenterHtml = canPresent
        ? `
          <div class="aoc-presenter-box">
            <div class="aoc-secret-strip" id="aoc-toggle-secret" title="Toque para ocultar/mostrar resposta">
              <span class="eyebrow mono" style="margin:0;">🎙️ APRESENTADOR • RESPOSTA (TOQUE P/ ${window._aocHideAnswer ? "MOSTRAR" : "OCULTAR"})</span>
              <strong class="aoc-secret-answer">${window._aocHideAnswer ? "••••••••" : window.escapeHtml(state.secret_answer)}</strong>
            </div>
            <div class="aoc-presenter-actions">
              <button type="button" id="btn-aoc-correct" class="btn btn-green btn-lg">✅ ACERTOU!</button>
              <button type="button" id="btn-aoc-fall" class="btn btn-danger btn-lg">🕳️ CAIU!</button>
            </div>
            <div style="margin-top:8px;display:flex;justify-content:center;">
              ${
                isFinal
                  ? `<button type="button" id="btn-aoc-pass" class="btn btn-yellow btn-sm">⏭️ Pular pergunta (volta no fim)</button>`
                  : `<button type="button" id="btn-aoc-skip" class="btn btn-ghost btn-sm">🔄 Trocar pergunta</button>`
              }
            </div>
          </div>
        `
        : isAnswering
          ? `<div class="aoc-answering-banner">🎤 É A SUA VEZ! Fale a resposta em voz alta antes do tempo zerar!</div>`
          : "";

      const diffBadgeMap = {
        facil: { cls: "badge-green", label: "🟢 FÁCIL" },
        medio: { cls: "badge-yellow", label: "🟡 MÉDIO" },
        dificil: { cls: "badge-red", label: "🔴 DIFÍCIL" },
      };
      const diffBadge = diffBadgeMap[q.difficulty] || diffBadgeMap.medio;

      mainStageHtml = `
        <div class="cyber-panel aoc-question-card ${isAnswering ? "is-my-turn" : ""}">
          <div class="aoc-q-top">
            <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">
              <span class="badge ${diffBadge.cls} mono">${diffBadge.label}</span>
              <span class="badge ${isFinal ? "badge-pink" : "badge-cyan"} mono">
                ${isFinal ? `🔥 DESAFIO FINAL ${state.final_solved}/${state.final_total}` : window.escapeHtml(q.category || "QUIZ")}
              </span>
              ${isFinal ? `<span class="badge badge-cyan mono">${window.escapeHtml(q.category || "")}</span>` : ""}
            </div>
            <div class="aoc-timer mono" id="aoc-timer">--</div>
          </div>

          <div class="aoc-who-answers">
            Respondendo agora: <strong>${window.escapeHtml(avatarById[state.active_player_id] || "🦊")} ${window.escapeHtml(activeName)}</strong>
          </div>

          <h2 class="aoc-q-text">${window.escapeHtml(q.question || "")}</h2>

          <div class="aoc-tiles-wrap">
            ${this._renderMaskedTiles(q.masked)}
          </div>

          ${lastRevHtml}
          ${presenterHtml}
        </div>
      `;
    } else if (state.phase === "coin_pick" || state.phase === "coin_result") {
      const isResult = state.phase === "coin_result";
      const coin = state.coin || {};
      const sideA = coin.A;
      const sideB = coin.B;

      mainStageHtml = `
        <div class="cyber-panel aoc-stage-card">
          <span class="eyebrow mono">🪙 MOEDA DO ADVERSÁRIO</span>
          <h2>${isResult ? "Resultado da Moeda!" : `👑 ${window.escapeHtml(leaderName)}, escolha um lado!`}</h2>
          ${
            state.last_answer_reveal
              ? `<p class="text-muted mono" style="margin-top:4px;">Resposta anterior: <strong>${window.escapeHtml(state.last_answer_reveal.answer)}</strong></p>`
              : ""
          }
          <div class="aoc-coin-grid">
            <button type="button" class="aoc-coin-btn ${isResult && coin.picked === "A" ? "is-picked" : ""}"
              ${!isResult && canLeadOrHost ? 'data-aoc-coin="A"' : "disabled"}>
              <span class="mono">LADO A</span>
              <strong>${isResult && sideA ? window.escapeHtml(sideA.label) : "🪙 ?"}</strong>
            </button>
            <button type="button" class="aoc-coin-btn ${isResult && coin.picked === "B" ? "is-picked" : ""}"
              ${!isResult && canLeadOrHost ? 'data-aoc-coin="B"' : "disabled"}>
              <span class="mono">LADO B</span>
              <strong>${isResult && sideB ? window.escapeHtml(sideB.label) : "🪙 ?"}</strong>
            </button>
          </div>
          ${
            isResult && canLeadOrHost
              ? `<button type="button" id="btn-aoc-continue" class="btn btn-primary btn-lg" style="margin-top:14px;">CONTINUAR ▸</button>`
              : ""
          }
        </div>
      `;
    } else if (state.phase === "final_offer") {
      const halfPrize = Math.floor((state.pot || 0) / 2);
      const doublePrize = state.pot > 0 ? state.pot * 2 : 50000;
      mainStageHtml = `
        <div class="cyber-panel aoc-stage-card is-highlight">
          <span class="eyebrow mono">🏆 ÚLTIMO SOBREVIVENTE!</span>
          <h2>👑 ${window.escapeHtml(leaderName)} derrubou todo mundo!</h2>
          <p style="margin-top:8px;">Prêmio acumulado: <strong class="mono text-green">${this._formatBrl(state.pot)}</strong></p>
          <p class="text-muted" style="margin-top:6px;">
            Leve metade garantida agora ou encare <strong>10 perguntas em 2 minutos</strong> para ganhar <strong>${this._formatBrl(doublePrize)}</strong>!
          </p>
          ${
            canLeadOrHost
              ? `
                <div class="aoc-offer-actions">
                  <button type="button" id="btn-aoc-start-final" class="btn btn-pink btn-lg">🔥 DESAFIO FINAL (${this._formatBrl(doublePrize)})</button>
                  <button type="button" id="btn-aoc-take-half" class="btn btn-green btn-lg">💰 LEVAR METADE (${this._formatBrl(halfPrize)})</button>
                </div>
              `
              : `<p class="text-muted mono" style="margin-top:12px;">Aguardando decisão de ${window.escapeHtml(leaderName)}...</p>`
          }
        </div>
      `;
    } else if (state.phase === "finished") {
      const won = state.outcome === "won_final" || state.outcome === "took_half";
      mainStageHtml = `
        <div class="cyber-panel aoc-stage-card ${won ? "is-win" : "is-fail"}">
          <span class="eyebrow mono">${won ? "🏆 FIM DE JOGO • CAMPEÃO" : "🕳️ FIM DE JOGO • ALÇAPÃO"}</span>
          <h2>${won ? `${window.escapeHtml(nameById[state.winner_id] || leaderName)} levou ${this._formatBrl(state.final_prize)}!` : `${window.escapeHtml(leaderName)} caiu no Desafio Final!`}</h2>
          <p style="margin-top:6px;">${window.escapeHtml(state.last_event || "")}</p>
          ${
            you.is_host
              ? `<button type="button" id="btn-aoc-new-round" class="btn btn-primary btn-lg" style="margin-top:14px;">🔄 NOVA PARTIDA</button>`
              : `<p class="text-muted mono" style="margin-top:10px;font-size:0.8rem;">Aguardando o Mestre iniciar nova partida...</p>`
          }
        </div>
      `;
    }

    const canPickOpponent = state.phase === "choose_opponent" && canLeadOrHost;

    container.innerHTML = `
      <div class="aoc-layout ${isScreen ? "is-screen" : ""}">
        ${hudHtml}
        <div class="aoc-event-strip mono" style="display:flex;justify-content:space-between;align-items:center;gap:8px;">
          <span>${window.escapeHtml(state.last_event || "")}</span>
          <button type="button" id="btn-aoc-music" class="btn ${window._aocMusicEnabled ? "btn-yellow" : "btn-ghost"} btn-sm" style="flex-shrink:0;" title="Música de tensão">
            ${window._aocMusicEnabled ? "🎵 Música" : "🔇 Música"}
          </button>
        </div>
        ${mainStageHtml}
        <div class="cyber-panel">
          <span class="eyebrow mono">PALCO • PLATAFORMAS</span>
          <div class="aoc-platforms-grid">
            ${this._renderStagePlatforms(state, avatarById, canPickOpponent)}
          </div>
        </div>
      </div>
    `;

    // Start live synchronized countdown timer + accelerating tension music if active
    if ((state.phase === "duel" || state.phase === "final_challenge") && state.timer_ends_at) {
      const clockOffset = Date.now() / 1000 - (state.server_now || Date.now() / 1000);
      const totalDur = Math.max(
        1,
        (state.timer_ends_at - (state.timer_started_at || state.timer_ends_at - (state.duration || 30)))
      );
      const timerEl = container.querySelector("#aoc-timer");
      let lastBeepSec = null;
      let zeroPlayed = false;

      const getRemaining = () => {
        const nowServer = Date.now() / 1000 - clockOffset;
        return Math.max(0, state.timer_ends_at - nowServer);
      };

      if (
        window._aocMusicEnabled &&
        window.MangueFX &&
        typeof window.MangueFX.startTensionMusic === "function"
      ) {
        window.MangueFX.startTensionMusic(() => {
          const rem = getRemaining();
          return Math.max(0, Math.min(1, 1 - rem / totalDur));
        });
      }

      const tick = () => {
        if (!timerEl) return;
        const rem = getRemaining();
        const ceilRem = Math.ceil(rem);
        timerEl.textContent = this._formatTime(rem);
        timerEl.classList.toggle("is-urgent", ceilRem <= 5);
        if (ceilRem <= 5 && ceilRem > 0 && lastBeepSec !== ceilRem) {
          lastBeepSec = ceilRem;
          if (window.MangueFX) window.MangueFX.tick();
        }
        if (rem <= 0) {
          timerEl.textContent = "0s ⏰";
          if (!zeroPlayed) {
            zeroPlayed = true;
            if (window.MangueFX) window.MangueFX.revealErr();
          }
          this._clearTimer();
        }
      };
      tick();
      window._aocTimerInterval = setInterval(tick, 200);
    }

    // Bindings
    container.querySelector("#btn-aoc-music")?.addEventListener("click", () => {
      window._aocMusicEnabled = !window._aocMusicEnabled;
      this.render(container, data, send);
    });
    container.querySelectorAll("[data-aoc-pick]").forEach((btn) => {
      btn.addEventListener("click", () => {
        send({
          type: "game_action",
          action: "choose_opponent",
          payload: { target_player_id: btn.dataset.aocPick },
        });
      });
    });

    container.querySelector("#aoc-toggle-secret")?.addEventListener("click", () => {
      window._aocHideAnswer = !window._aocHideAnswer;
      this.render(container, data, send);
    });

    container.querySelector("#btn-aoc-correct")?.addEventListener("click", () => {
      send({ type: "game_action", action: "mark_correct", payload: {} });
    });

    container.querySelector("#btn-aoc-fall")?.addEventListener("click", () => {
      send({ type: "game_action", action: "mark_fall", payload: {} });
    });

    container.querySelector("#btn-aoc-skip")?.addEventListener("click", () => {
      send({ type: "game_action", action: "skip_question", payload: {} });
    });

    container.querySelector("#btn-aoc-pass")?.addEventListener("click", () => {
      send({ type: "game_action", action: "pass_final_question", payload: {} });
    });

    container.querySelectorAll("[data-aoc-coin]").forEach((btn) => {
      btn.addEventListener("click", () => {
        send({
          type: "game_action",
          action: "pick_coin",
          payload: { side: btn.dataset.aocCoin },
        });
      });
    });

    container.querySelector("#btn-aoc-continue")?.addEventListener("click", () => {
      send({ type: "game_action", action: "continue_after_coin", payload: {} });
    });

    container.querySelector("#btn-aoc-start-final")?.addEventListener("click", () => {
      send({ type: "game_action", action: "start_final", payload: {} });
    });

    container.querySelector("#btn-aoc-take-half")?.addEventListener("click", () => {
      send({ type: "game_action", action: "take_half", payload: {} });
    });

    container.querySelector("#btn-aoc-new-round")?.addEventListener("click", () => {
      send({ type: "game_action", action: "new_round", payload: {} });
    });
  },
};
