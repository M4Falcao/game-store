window._f7FxPrev = null;

window.Flip7GameView = {
  _snapshotHands(hands) {
    const snap = {};
    Object.entries(hands || {}).forEach(([pid, h]) => {
      snap[pid] = {
        numbers: [...(h.numbers || [])],
        modifiers: [...(h.modifiers || [])],
        multipliers: [...(h.multipliers || [])],
        second_chance: Boolean(h.second_chance),
        busted_card: h.busted_card ?? null,
        status: h.status || "active",
      };
    });
    return snap;
  },

  _detectDrawnCard(prevHands, currHands, playerMap) {
    for (const [pid, curr] of Object.entries(currHands || {})) {
      const prev = prevHands?.[pid];
      if (!prev) continue;
      const name = playerMap[pid]?.name || "Jogador";

      if (curr.status === "flip7" && prev.status !== "flip7") {
        const lastNum = curr.numbers[curr.numbers.length - 1] ?? "7";
        return {
          eyebrow: `FLIP 7 • ${name}`,
          value: `🔥 ${lastNum}`,
          subtitle: "7 CARTAS DIFERENTES! (+15 PTS)",
          tone: "yellow",
          onFlipSound: "victory",
          confetti: true,
          flash: "yellow",
          suspenseMs: 420,
          holdMs: 1450,
        };
      }
      if (curr.status === "busted" && prev.status !== "busted") {
        const dup = curr.busted_card ?? "?";
        return {
          eyebrow: `ESTOUROU • ${name}`,
          value: `💥 ${dup}`,
          subtitle: "CARTA REPETIDA! PERDEU A RODADA",
          tone: "red",
          onFlipSound: "bustBoom",
          flash: "red",
          suspenseMs: 380,
          holdMs: 1350,
        };
      }
      if (curr.status === "frozen" && prev.status !== "frozen") {
        return {
          eyebrow: `CONGELADO • ${name}`,
          value: "❄",
          subtitle: "CONGELOU OS PONTOS DA RODADA!",
          tone: "cyan",
          onFlipSound: "freeze",
          flash: "cyan",
          suspenseMs: 320,
          holdMs: 1150,
        };
      }
      if (curr.second_chance && !prev.second_chance) {
        return {
          eyebrow: `CARTA ESPECIAL • ${name}`,
          value: "🛡 2ª",
          subtitle: "2ª CHANCE ATIVADA!",
          tone: "pink",
          onFlipSound: "shield",
          suspenseMs: 320,
          holdMs: 1100,
        };
      }
      if (curr.multipliers.length > prev.multipliers.length) {
        const mul = curr.multipliers[curr.multipliers.length - 1];
        return {
          eyebrow: `MULTIPLICADOR • ${name}`,
          value: `×${mul}`,
          subtitle: "PONTOS MULTIPLICADOS!",
          tone: "yellow",
          onFlipSound: "revealOk",
          flash: "yellow",
          suspenseMs: 340,
          holdMs: 1150,
        };
      }
      if (curr.modifiers.length > prev.modifiers.length) {
        const mod = curr.modifiers[curr.modifiers.length - 1];
        const isNeg = mod < 0;
        return {
          eyebrow: `${isNeg ? "SABOTAGEM" : "BÔNUS"} • ${name}`,
          value: isNeg ? `${mod}` : `+${mod}`,
          subtitle: isNeg ? "PENALIDADE NA MÃO!" : "PONTOS EXTRAS!",
          tone: isNeg ? "red" : "green",
          onFlipSound: isNeg ? "bustBoom" : "revealOk",
          flash: isNeg ? "red" : "green",
          suspenseMs: 320,
          holdMs: 1100,
        };
      }
      if (curr.numbers.length > prev.numbers.length) {
        const added = curr.numbers.find((n) => !prev.numbers.includes(n)) ?? curr.numbers[curr.numbers.length - 1];
        return {
          eyebrow: `CARTA PUXADA • ${name}`,
          value: String(added),
          subtitle: `${curr.numbers.length}/7 NÚMEROS NA MESA`,
          tone: added >= 10 ? "purple" : "cyan",
          onFlipSound: added >= 10 ? "impact" : "place",
          suspenseMs: 300,
          holdMs: 920,
        };
      }
    }
    return null;
  },

  _triggerFeedback(state, you, playerMap, container) {
    const FX = window.MangueFX;
    if (!FX) return;
    const isMyTurn = state.phase === "playing" && state.current_player_id === you.player_id;
    const handsSnap = this._snapshotHands(state.hands);
    const prev = window._f7FxPrev;
    window._f7FxPrev = {
      round: state.round_number,
      phase: state.phase,
      lastEvent: state.last_event || "",
      isMyTurn,
      hands: handsSnap,
    };
    if (!prev) return;

    if (state.phase === "finished" && prev.phase !== "finished") {
      const winners = (state.winner_ids || []).map((id) => playerMap[id]?.name || "?").join(" & ");
      FX.showSplash({
        icon: "🏆",
        title: `${winners} VENCEU!`,
        subtitle: `Meta de ${state.target_score} pontos atingida!`,
        tone: "yellow",
        sound: "victory",
        confetti: true,
        flash: "yellow",
        holdMs: 1800,
      });
      return;
    }

    if (state.phase === "pending_target" && prev.phase !== "pending_target" && state.pending_action) {
      const actorName = playerMap[state.pending_action.actor_id]?.name || "Jogador";
      const label = state.pending_action.card?.label || "AÇÃO";
      FX.showCardReveal({
        eyebrow: `CARTA DE AÇÃO • ${actorName}`,
        value: `⚡ ${label}`,
        subtitle: "ESCOLHA UM ALVO NA MESA!",
        tone: "pink",
        onFlipSound: "impact",
        flash: "yellow",
        suspenseMs: 320,
        holdMs: 1150,
      });
      return;
    }

    if (state.round_number === prev.round) {
      const drawn = this._detectDrawnCard(prev.hands, handsSnap, playerMap);
      if (drawn) {
        FX.showCardReveal(drawn);
        return;
      }
    }

    const ev = (state.last_event || "").toLowerCase();
    if (state.last_event && state.last_event !== prev.lastEvent) {
      if (ev.includes("parou")) {
        FX.place();
      } else if (ev.includes("estourou") || ev.includes("sabotag")) {
        FX.bustBoom();
        FX.shake(container.querySelector(".f7-event-banner"));
      } else {
        FX.cardFlip();
      }
    }
    if (isMyTurn && !prev.isMyTurn) {
      FX.turn();
    }
  },

  _renderCardChips(hand) {
    const bustedVal = hand.busted_card;
    const nums = (hand.numbers || [])
      .map((n) => {
        const isDup = bustedVal !== null && bustedVal !== undefined && n === bustedVal;
        return `<span class="f7-card ${isDup ? "f7-bust" : "f7-num"}">${n}</span>`;
      })
      .join("");
    const bustedCardHtml =
      bustedVal !== null && bustedVal !== undefined
        ? `<span class="f7-card f7-bust" title="Carta repetida que causou a explosão">💥 ${bustedVal}</span>`
        : "";
    const muls = (hand.multipliers || [])
      .map((m) => `<span class="f7-card f7-mul">×${m}</span>`)
      .join("");
    const mods = (hand.modifiers || [])
      .map((m) => `<span class="f7-card ${m < 0 ? "f7-neg" : "f7-mod"}">${m > 0 ? `+${m}` : m}</span>`)
      .join("");
    const sc = hand.second_chance
      ? `<span class="f7-card f7-shield">🛡 2ª</span>`
      : "";

    if (!nums && !bustedCardHtml && !muls && !mods && !sc) {
      return `<span class="text-muted mono" style="font-size:0.8rem;">Sem cartas ainda</span>`;
    }
    return `${nums}${bustedCardHtml}${muls}${mods}${sc}`;
  },

  _statusBadge(status, isCurrent) {
    if (status === "flip7") return '<span class="badge badge-yellow">🔥 FLIP 7! (+15)</span>';
    if (status === "busted") return '<span class="badge badge-red">💥 ESTOUROU</span>';
    if (status === "frozen") return '<span class="badge badge-cyan">❄ CONGELADO</span>';
    if (status === "stayed") return '<span class="badge badge-green">🛑 PAROU</span>';
    if (isCurrent) return '<span class="badge badge-yellow">▶ VEZ</span>';
    return '<span class="badge badge-cyan">ATIVO</span>';
  },

  _renderRemainingNumbersGrid(state) {
    const tiles = Array.from({ length: 13 }, (_, n) => {
      const key = String(n);
      const rem = state.remaining_numbers?.[key] ?? 0;
      const max = state.max_per_number?.[key] ?? (n === 0 ? 1 : n);
      const pct = max > 0 ? Math.round((rem / max) * 100) : 0;
      const cls = rem === 0 ? "empty" : rem === 1 ? "low" : "";
      return `
        <div class="f7-rem-tile ${cls}">
          <div class="f7-rem-num">${n}</div>
          <div class="f7-rem-count mono">${rem}<span class="f7-rem-max">/${max}</span></div>
          <div class="f7-rem-bar"><span style="width:${pct}%;"></span></div>
        </div>
      `;
    }).join("");

    return `
      <div class="cyber-panel f7-rem-panel">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:10px;flex-wrap:wrap;">
          <span class="eyebrow mono" style="margin:0;">CARTAS DE NÚMERO RESTANTES NO BARALHO</span>
          <span class="badge badge-cyan mono">META: ${state.target_score} PTS • RODADA #${state.round_number}</span>
        </div>
        <div class="f7-rem-grid">${tiles}</div>
      </div>
    `;
  },

  render(container, data, send) {
    const { match, you } = data;
    const state = match.state;
    const isScreen = Boolean(you.is_screen);
    const playerMap = {};
    state.players.forEach((p) => {
      playerMap[p.id] = p;
    });

    const isPlaying = state.phase === "playing";
    const isPending = state.phase === "pending_target";
    const isRoundEnd = state.phase === "round_end";
    const isFinished = state.phase === "finished";

    const currentPlayer = state.current_player_id ? playerMap[state.current_player_id] : null;
    const isMyTurn = isPlaying && state.current_player_id === you.player_id;
    const myHand = state.hands[you.player_id];

    // 1. Event banner (1 clean line)
    const eventBannerHtml = `
      <div class="f7-event-banner mono">
        <span>${window.escapeHtml(state.last_event || "")}</span>
        ${state.expansion ? '<span class="badge badge-pink">VINGANÇA</span>' : ""}
      </div>
    `;

    // 2. Game Over / Round End Banner
    let phaseBannerHtml = "";
    if (isFinished) {
      const winners = (state.winner_ids || []).map((id) => playerMap[id]?.name || "?").join(" & ");
      phaseBannerHtml = `
        <div class="result-banner">
          <h2 class="text-yellow">🏆 ${window.escapeHtml(winners)} VENCEU!</h2>
          <p class="mono" style="margin-top:4px;">Meta de ${state.target_score} pontos atingida!</p>
          ${
            you.is_host
              ? `<button id="f7-back-lobby" class="btn btn-primary" style="margin-top:12px;">VOLTAR AO LOBBY ▸</button>`
              : ""
          }
        </div>
      `;
    } else if (isRoundEnd) {
      phaseBannerHtml = `
        <div class="cyber-panel" style="text-align:center;margin-bottom:14px;border-color:var(--yellow);">
          <h3 class="text-yellow">RODADA #${state.round_number} CONCLUÍDA</h3>
          <p class="text-muted" style="margin:6px 0 12px;">Pontuações calculadas e somadas automaticamente.</p>
          ${
            you.is_host || isScreen
              ? `<button id="f7-next-round" class="btn btn-green btn-lg">PRÓXIMA RODADA ▸</button>`
              : `<span class="mono text-muted" style="font-size:0.82rem;">Aguardando próxima rodada...</span>`
          }
        </div>
      `;
    }

    // 3. Pending Target Selection Panel (Freeze / Flip 3 / Flip 4 / Steal / Swap / Sabotage / 2ª Chance)
    let pendingTargetHtml = "";
    if (isPending && state.pending_action) {
      const pa = state.pending_action;
      const canChoose = pa.actor_id === you.player_id || you.is_host;
      const actorName = playerMap[pa.actor_id]?.name || "?";
      const targetCards = pa.eligible_ids
        .map((tid) => {
          const p = playerMap[tid];
          const h = state.hands[tid];
          const pts = h?.score_breakdown?.total ?? 0;
          return `
            <div class="agent-card ${canChoose ? "selectable" : ""}" data-f7-target="${canChoose ? tid : ""}">
              <div class="player-name">${window.escapeHtml(p?.name || "?")}</div>
              <div class="mono text-cyan" style="font-size:0.82rem;margin-top:4px;">+${pts} pts (${h?.numbers?.length || 0}/7)</div>
            </div>
          `;
        })
        .join("");

      pendingTargetHtml = `
        <div class="cyber-panel accent-pink" style="margin-bottom:14px;">
          <span class="eyebrow mono">⚡ CARTA DE AÇÃO: ${window.escapeHtml(pa.card.label)}</span>
          <h3>${canChoose ? window.escapeHtml(pa.prompt) : `Aguardando ${window.escapeHtml(actorName)} escolher alvo...`}</h3>
          <div class="agents-grid">${targetCards}</div>
        </div>
      `;
    }

    // 4. Player Controls Panel (on Phone, when participant)
    let myControlPanelHtml = "";
    if (!isScreen && myHand && !isFinished) {
      const sb = myHand.score_breakdown;
      const myTotal = state.total_scores[you.player_id] ?? 0;
      const canStay = isMyTurn && (myHand.numbers.length > 0 || myHand.modifiers.length > 0);

      myControlPanelHtml = `
        <div class="cyber-panel f7-my-panel ${isMyTurn ? "my-turn" : ""}" style="margin-bottom:14px;">
          <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:10px;">
            <div>
              <span class="eyebrow mono" style="margin:0;">SUA MÃO (${myHand.numbers.length}/7 NÚMEROS)</span>
              <div class="mono" style="font-size:0.85rem;margin-top:2px;">
                Rodada: <strong class="text-yellow">+${sb.total} pts</strong> &nbsp;•&nbsp;
                Total: <strong class="text-cyan">${myTotal}/${state.target_score}</strong>
              </div>
            </div>
            ${this._statusBadge(myHand.status, isMyTurn)}
          </div>

          <div class="f7-cards-row">${this._renderCardChips(myHand)}</div>

          ${
            isMyTurn
              ? `
                <div class="vote-buttons-row" style="margin-top:14px;">
                  <button id="f7-btn-hit" class="btn btn-primary btn-lg">🃏 COMPRAR</button>
                  <button id="f7-btn-stay" class="btn btn-green btn-lg" ${canStay ? "" : "disabled"}>
                    🛑 PARAR (+${sb.total})
                  </button>
                </div>
              `
              : isPlaying && currentPlayer
                ? `<p class="text-muted mono" style="margin-top:12px;font-size:0.82rem;text-align:center;">
                    Vez de <strong class="text-yellow">${window.escapeHtml(currentPlayer.name)}</strong>...
                  </p>`
                : ""
          }
        </div>
      `;
    }

    // 5. All Players Table (Live hands + auto-calculated round & total scores)
    const sortedPlayers = [...state.players].sort((a, b) => {
      if (isFinished || isRoundEnd) {
        return (state.total_scores[b.id] ?? 0) - (state.total_scores[a.id] ?? 0);
      }
      return 0;
    });

    const playersBoardHtml = sortedPlayers
      .map((p) => {
        const h = state.hands[p.id];
        const sb = h.score_breakdown;
        const isCurrent = isPlaying && state.current_player_id === p.id;
        const total = state.total_scores[p.id] ?? 0;
        const lastPts = state.last_round_scores?.[p.id];
        return `
          <div class="f7-player-card ${isCurrent ? "current" : ""} ${h.status === "busted" ? "busted" : ""}">
            <div class="f7-player-head">
              <div style="display:flex;align-items:center;gap:8px;min-width:0;">
                <span class="player-name">${window.escapeHtml(p.name)}</span>
                ${this._statusBadge(h.status, isCurrent)}
              </div>
              <div class="f7-score-pill mono">
                <span class="text-yellow">${isRoundEnd || isFinished ? `+${lastPts ?? 0}` : `+${sb.total}`}</span>
                <span class="text-muted">|</span>
                <strong class="text-cyan">${total}</strong>
              </div>
            </div>
            <div class="f7-cards-row">${this._renderCardChips(h)}</div>
          </div>
        `;
      })
      .join("");

    // Remaining number cards grid: ALWAYS prominently on Tela (TV)!
    const remainingGridHtml = isScreen ? this._renderRemainingNumbersGrid(state) : "";

    container.innerHTML = `
      <div class="${isScreen ? "screen-stage" : ""}">
        ${phaseBannerHtml}
        ${eventBannerHtml}
        ${remainingGridHtml}
        ${pendingTargetHtml}
        ${myControlPanelHtml}

        <div class="cyber-panel">
          <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px;">
            <span class="eyebrow mono" style="margin:0;">MESA & PLACAR (META ${state.target_score})</span>
            <span class="mono text-muted" style="font-size:0.75rem;">RODADA #${state.round_number}</span>
          </div>
          <div class="f7-players-grid">${playersBoardHtml}</div>
        </div>
      </div>
    `;

    // Bind events
    container.querySelector("#f7-btn-hit")?.addEventListener("click", () => {
      send({ type: "game_action", action: "hit", payload: {} });
    });

    container.querySelector("#f7-btn-stay")?.addEventListener("click", () => {
      send({ type: "game_action", action: "stay", payload: {} });
    });

    container.querySelectorAll("[data-f7-target]").forEach((el) => {
      const tid = el.dataset.f7Target;
      if (!tid) return;
      el.addEventListener("click", () => {
        send({ type: "game_action", action: "choose_target", payload: { target_player_id: tid } });
      });
    });

    container.querySelector("#f7-next-round")?.addEventListener("click", () => {
      send({ type: "game_action", action: "next_round", payload: {} });
    });

    container.querySelector("#f7-back-lobby")?.addEventListener("click", () => {
      send({ type: "end_match" });
    });

    this._triggerFeedback(state, you, playerMap, container);
  },
};
