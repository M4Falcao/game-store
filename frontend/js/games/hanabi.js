window._hanabiSelectedCard = null;
window._hanabiClueTarget = null;
window._hanabiFxPrev = null;

window.HanabiGameView = {
  COLOR_META: {
    red: { label: "Vermelho", short: "VM", bg: "#ff595e", text: "#ffffff", soft: "#fee2e2" },
    yellow: { label: "Amarelo", short: "AM", bg: "#ffd23f", text: "#14141a", soft: "#fff3b0" },
    green: { label: "Verde", short: "VD", bg: "#2ceaa3", text: "#14141a", soft: "#d1fae5" },
    blue: { label: "Azul", short: "AZ", bg: "#3b82f6", text: "#ffffff", soft: "#dbeafe" },
    white: { label: "Branco", short: "BR", bg: "#ffffff", text: "#14141a", soft: "#f4ede0" },
    purple: { label: "Roxo", short: "RX", bg: "#a78bfa", text: "#14141a", soft: "#ede9fe" },
  },

  _triggerFeedback(state, you) {
    const FX = window.MangueFX;
    if (!FX) return;
    const key = `${state.round_number}:${state.turn_index}:${state.clues}:${state.fuses}:${state.fireworks_sum}:${state.phase}:${state.last_action?.text || ""}`;
    const prev = window._hanabiFxPrev;
    window._hanabiFxPrev = { key, phase: state.phase, fuses: state.fuses, fireworks: state.fireworks_sum };
    if (!prev || prev.key === key) return;

    if (state.phase === "finished" && prev.phase !== "finished") {
      const exploded = state.result === "exploded";
      FX.showSplash({
        icon: exploded ? "💥" : "🎆",
        title: exploded ? "EXPLOSÃO!" : `${state.score} / ${state.max_score} PONTOS`,
        subtitle: state.rating || "",
        tone: exploded ? "red" : "yellow",
        sound: exploded ? "bustBoom" : "victory",
        confetti: !exploded && state.score >= Math.floor(state.max_score * 0.68),
        flash: exploded ? "red" : "yellow",
        holdMs: 1700,
      });
      return;
    }

    try {
      const kind = state.last_action?.kind;
      if (kind === "play_ok") {
        FX.revealOk();
        if (state.last_action?.card?.number === 5 && typeof FX.screenFlash === "function") {
          FX.screenFlash("yellow");
        }
      } else if (kind === "play_fail") {
        FX.bustBoom();
        if (typeof FX.screenFlash === "function") FX.screenFlash("red");
      } else if (kind === "clue") {
        if (state.last_action?.target_id === you.player_id) {
          if (typeof FX.turn === "function") FX.turn();
        } else {
          FX.place();
        }
      } else if (kind === "discard") {
        FX.place();
      }
    } catch (err) {
      console.error("Hanabi FX error:", err);
    }
  },

  _renderFireworks(state) {
    return state.colors
      .map((c) => {
        const meta = this.COLOR_META[c] || this.COLOR_META.white;
        const val = state.stacks[c] || 0;
        const pips = [1, 2, 3, 4, 5]
          .map((n) => `<span class="hanabi-pip ${n <= val ? "on" : ""}"></span>`)
          .join("");
        return `
          <div class="hanabi-stack ${val === 5 ? "complete" : ""}" style="--h-bg:${meta.bg};--h-text:${meta.text};--h-soft:${meta.soft};">
            <span class="hanabi-stack-label mono">${meta.short}</span>
            <strong class="hanabi-stack-num">${val}</strong>
            <div class="hanabi-pips">${pips}</div>
          </div>
        `;
      })
      .join("");
  },

  _renderDiscard(state) {
    const byColor = {};
    state.colors.forEach((c) => {
      byColor[c] = [];
    });
    (state.discard || []).forEach((d) => {
      if (!byColor[d.color]) byColor[d.color] = [];
      byColor[d.color].push(d.number);
    });

    const total = (state.discard || []).length;
    if (total === 0) {
      return `<p class="text-muted mono" style="font-size:0.8rem;">Nenhuma carta descartada ainda.</p>`;
    }

    const rows = state.colors
      .filter((c) => byColor[c].length > 0)
      .map((c) => {
        const meta = this.COLOR_META[c] || this.COLOR_META.white;
        const nums = [...byColor[c]].sort((a, b) => a - b);
        const chips = nums
          .map((n) => `<span class="hanabi-disc-chip" style="background:${meta.bg};color:${meta.text};">${n}</span>`)
          .join("");
        return `
          <div class="hanabi-disc-row">
            <span class="hanabi-disc-color mono">${meta.label}</span>
            <div class="hanabi-disc-chips">${chips}</div>
          </div>
        `;
      })
      .join("");

    return `<div class="hanabi-disc-list">${rows}</div>`;
  },

  _renderCard(card, { clickable = false, selected = false, touched = false, idx = 0, showClueBadges = true } = {}) {
    const hidden = Boolean(card.hidden);
    const displayColor = hidden ? card.known_color : card.color;
    const meta = displayColor ? this.COLOR_META[displayColor] : null;
    const bgStyle = meta
      ? `background:${meta.bg};color:${meta.text};`
      : `background:var(--bg-elevated);color:var(--ink);`;

    const displayNum = hidden ? (card.known_number ?? "?") : card.number;
    const knownColorMeta = card.known_color ? this.COLOR_META[card.known_color] : null;

    let clueBar = "";
    if (showClueBadges && !hidden) {
      const tags = [];
      if (knownColorMeta) {
        tags.push(`<span class="hanabi-known-tag" title="Sabe a cor">🎨</span>`);
      }
      if (card.known_number) {
        tags.push(`<span class="hanabi-known-tag" title="Sabe o número">#${card.known_number}</span>`);
      }
      clueBar = `<div class="hanabi-card-known">${tags.join("") || `<span class="hanabi-unknown-dot">·</span>`}</div>`;
    } else if (hidden) {
      const hints = [];
      if (knownColorMeta) hints.push(knownColorMeta.short);
      if (card.known_number) hints.push(`#${card.known_number}`);
      clueBar = `<div class="hanabi-card-known mono">${hints.length ? hints.join(" ") : "oculto"}</div>`;
    }

    const classes = [
      "hanabi-card",
      hidden ? "is-hidden" : "is-visible",
      clickable ? "is-clickable" : "",
      selected ? "is-selected" : "",
      touched ? "is-touched" : "",
    ]
      .filter(Boolean)
      .join(" ");

    return `
      <button type="button" class="${classes}" style="${bgStyle}" ${clickable ? `data-my-card="${idx}"` : "disabled"}>
        ${touched ? `<span class="hanabi-touched-badge">💡</span>` : ""}
        <span class="hanabi-card-num">${displayNum}</span>
        ${clueBar}
      </button>
    `;
  },

  _renderCluePicker(targetPlayer, hand, state) {
    const colorCounts = {};
    const numCounts = {};
    hand.forEach((c) => {
      colorCounts[c.color] = (colorCounts[c.color] || 0) + 1;
      numCounts[c.number] = (numCounts[c.number] || 0) + 1;
    });

    const colorBtns = state.colors
      .filter((c) => colorCounts[c] > 0)
      .map((c) => {
        const meta = this.COLOR_META[c];
        return `
          <button type="button" class="hanabi-clue-btn" style="background:${meta.bg};color:${meta.text};"
            data-clue-target="${targetPlayer.id}" data-clue-type="color" data-clue-val="${c}">
            ${meta.label} (${colorCounts[c]})
          </button>
        `;
      })
      .join("");

    const numBtns = [1, 2, 3, 4, 5]
      .filter((n) => numCounts[n] > 0)
      .map((n) => {
        return `
          <button type="button" class="hanabi-clue-btn hanabi-clue-num"
            data-clue-target="${targetPlayer.id}" data-clue-type="number" data-clue-val="${n}">
            #${n} (${numCounts[n]})
          </button>
        `;
      })
      .join("");

    return `
      <div class="hanabi-clue-picker">
        <div class="hanabi-clue-picker-head">
          <span class="eyebrow mono" style="margin:0;">💡 DICA PARA ${window.escapeHtml(targetPlayer.name)}</span>
          <button type="button" class="btn btn-ghost btn-sm" data-close-clue>✕</button>
        </div>
        <div class="hanabi-clue-row">${colorBtns}</div>
        <div class="hanabi-clue-row">${numBtns}</div>
      </div>
    `;
  },

  render(container, data, send) {
    const { match, you, room } = data;
    const state = match.state;
    this._triggerFeedback(state, you);

    const avatarById = {};
    (room.members || []).forEach((m) => {
      avatarById[m.id] = m.avatar || "🦊";
    });

    const isMyTurn = state.phase === "playing" && state.current_player_id === you.player_id;
    const isFinished = state.phase === "finished";
    const isScreen = Boolean(you.is_screen);
    const currentPlayer = state.players.find((p) => p.id === state.current_player_id);

    // Clear stale local selections when turn changes or game ends
    const myHand = state.hands[you.player_id] || [];
    if (!isMyTurn || window._hanabiSelectedCard === null || window._hanabiSelectedCard >= myHand.length) {
      window._hanabiSelectedCard = null;
    }
    if (!isMyTurn || state.clues <= 0) {
      window._hanabiClueTarget = null;
    }

    const lastAction = state.last_action || {};
    const touchedIds = lastAction.kind === "clue" ? lastAction.touched_indices || [] : [];
    const touchedTarget = lastAction.kind === "clue" ? lastAction.target_id : null;

    const fuseIcons = Array.from({ length: state.max_fuses }, (_, i) =>
      i < state.fuses ? "🔥" : "💀"
    ).join(" ");

    const deckLabel =
      state.final_turns_remaining !== null
        ? `⏳ Últimos ${state.final_turns_remaining} turnos`
        : `🃏 ${state.deck_count} no baralho`;

    const hudHtml = `
      <div class="hanabi-hud cyber-panel">
        <div class="hanabi-stat">
          <span class="eyebrow mono">DICAS</span>
          <strong class="mono ${state.clues === 0 ? "text-red" : "text-cyan"}">💡 ${state.clues}/${state.max_clues}</strong>
        </div>
        <div class="hanabi-stat">
          <span class="eyebrow mono">FUSÍVEIS</span>
          <strong class="mono ${state.fuses <= 1 ? "text-red" : ""}">${fuseIcons}</strong>
        </div>
        <div class="hanabi-stat">
          <span class="eyebrow mono">PONTOS</span>
          <strong class="mono text-green">🎆 ${state.score}/${state.max_score}</strong>
        </div>
        <div class="hanabi-stat">
          <span class="eyebrow mono">BARALHO</span>
          <strong class="mono">${deckLabel}</strong>
        </div>
      </div>
    `;

    const turnBannerHtml = isFinished
      ? `
        <div class="cyber-panel hanabi-finish-banner ${state.result === "exploded" ? "is-fail" : "is-win"}">
          <span class="eyebrow mono">${state.result === "exploded" ? "FIM DE JOGO • EXPLOSÃO" : "SHOW FINALIZADO"}</span>
          <h2>${state.score} / ${state.max_score} pontos</h2>
          <p>${window.escapeHtml(state.rating || "")}</p>
          ${
            you.is_host
              ? `<button type="button" id="btn-hanabi-new-round" class="btn btn-primary btn-lg" style="margin-top:12px;">🔄 NOVA PARTIDA</button>`
              : `<p class="text-muted mono" style="margin-top:8px;font-size:0.8rem;">Aguardando o Mestre iniciar nova partida...</p>`
          }
        </div>
      `
      : `
        <div class="hanabi-turn-strip ${isMyTurn ? "is-my-turn" : ""}">
          <div class="hanabi-turn-who">
            <strong>${isMyTurn ? "⚡ SUA VEZ DE JOGAR!" : `Vez de ${window.escapeHtml(avatarById[currentPlayer?.id] || "🦊")} ${window.escapeHtml(currentPlayer?.name || "...")}`}</strong>
            <span class="hanabi-last-event">${window.escapeHtml(lastAction.text || "")}</span>
          </div>
        </div>
      `;

    const fireworksHtml = `
      <div class="cyber-panel">
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px;">
          <span class="eyebrow mono" style="margin:0;">🎆 FOGOS NA MESA (1 → 5)</span>
          <span class="mono text-muted" style="font-size:0.78rem;">Rodada ${state.round_number}</span>
        </div>
        <div class="hanabi-stacks-grid ${state.colors.length === 6 ? "six" : ""}">
          ${this._renderFireworks(state)}
        </div>
      </div>
    `;

    // Build player hands section
    let handsHtml = "";
    if (isScreen) {
      // TV / Screen mode: show all hands safely face-down with clue badges only (never leaks secrets)
      const allHands = state.players
        .map((p) => {
          const hand = state.hands[p.id] || [];
          const isTurn = !isFinished && state.current_player_id === p.id;
          const cards = hand
            .map((c, idx) =>
              this._renderCard(c, {
                clickable: false,
                touched: touchedTarget === p.id && touchedIds.includes(idx),
                idx,
              })
            )
            .join("");
          return `
            <div class="cyber-panel hanabi-player-panel ${isTurn ? "is-active-turn" : ""}">
              <div class="hanabi-player-head">
                <strong>${window.escapeHtml(avatarById[p.id] || "🦊")} ${window.escapeHtml(p.name)}</strong>
                ${isTurn ? `<span class="badge badge-yellow">⚡ VEZ</span>` : ""}
              </div>
              <div class="hanabi-hand-row">${cards}</div>
            </div>
          `;
        })
        .join("");

      handsHtml = `<div class="hanabi-screen-hands">${allHands}</div>`;
    } else {
      // Player phone view: allies first (visible), then own hand (hidden + playable)
      const allies = state.players.filter((p) => p.id !== you.player_id);
      const alliesHtml = allies
        .map((p) => {
          const hand = state.hands[p.id] || [];
          const isTurn = !isFinished && state.current_player_id === p.id;
          const isClueOpen = isMyTurn && state.clues > 0 && window._hanabiClueTarget === p.id;
          const cards = hand
            .map((c, idx) =>
              this._renderCard(c, {
                clickable: false,
                touched: touchedTarget === p.id && touchedIds.includes(idx),
                idx,
              })
            )
            .join("");

          return `
            <div class="cyber-panel hanabi-player-panel ${isTurn ? "is-active-turn" : ""}">
              <div class="hanabi-player-head">
                <div>
                  <strong>${window.escapeHtml(avatarById[p.id] || "🦊")} ${window.escapeHtml(p.name)}</strong>
                  ${isTurn ? `<span class="badge badge-yellow" style="margin-left:6px;">⚡ VEZ</span>` : ""}
                </div>
                ${
                  isMyTurn && state.clues > 0
                    ? `<button type="button" class="btn ${isClueOpen ? "btn-primary" : "btn-yellow"} btn-sm" data-open-clue="${p.id}">💡 Dar Dica</button>`
                    : ""
                }
              </div>
              <div class="hanabi-hand-row">${cards}</div>
              ${isClueOpen ? this._renderCluePicker(p, hand, state) : ""}
            </div>
          `;
        })
        .join("");

      const myCardsHtml = myHand
        .map((c, idx) =>
          this._renderCard(c, {
            clickable: isMyTurn,
            selected: window._hanabiSelectedCard === idx,
            touched: touchedTarget === you.player_id && touchedIds.includes(idx),
            idx,
          })
        )
        .join("");

      let myActionBar = "";
      if (isMyTurn) {
        if (window._hanabiSelectedCard !== null) {
          const canDiscard = state.clues < state.max_clues;
          myActionBar = `
            <div class="hanabi-action-bar">
              <button type="button" class="btn btn-green btn-lg" id="btn-hanabi-play">🎆 JOGAR CARTA</button>
              <button type="button" class="btn btn-ghost btn-lg" id="btn-hanabi-discard" ${canDiscard ? "" : "disabled"}>
                🗑 DESCARTAR ${canDiscard ? "(+1 💡)" : "(8/8)"}
              </button>
            </div>
          `;
        } else {
          myActionBar = `<p class="text-muted mono" style="margin-top:10px;font-size:0.8rem;text-align:center;">Toque em uma das suas cartas para jogar/descartar ou clique em "💡 Dar Dica" em um aliado.</p>`;
        }
      }

      const mySectionHtml = `
        <div class="cyber-panel hanabi-my-hand ${isMyTurn ? "is-active-turn" : ""}">
          <div class="hanabi-player-head">
            <span class="eyebrow mono" style="margin:0;">🙈 SUA MÃO (VOCÊ SÓ VÊ AS DICAS)</span>
            ${isMyTurn ? `<span class="badge badge-green">SUA VEZ</span>` : ""}
          </div>
          <div class="hanabi-hand-row">${myCardsHtml || '<span class="text-muted">Sem cartas.</span>'}</div>
          ${myActionBar}
        </div>
      `;

      handsHtml = `${mySectionHtml}<div class="hanabi-allies-grid">${alliesHtml}</div>`;
    }

    const discardHtml = `
      <div class="cyber-panel">
        <span class="eyebrow mono">🗑 DESCARTE (${(state.discard || []).length})</span>
        ${this._renderDiscard(state)}
      </div>
    `;

    container.innerHTML = `
      <div class="hanabi-layout ${isScreen ? "is-screen" : ""}">
        ${hudHtml}
        ${turnBannerHtml}
        ${fireworksHtml}
        ${handsHtml}
        ${discardHtml}
      </div>
    `;

    // Event bindings
    container.querySelectorAll("[data-my-card]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const idx = Number(btn.dataset.myCard);
        window._hanabiSelectedCard = window._hanabiSelectedCard === idx ? null : idx;
        window._hanabiClueTarget = null;
        this.render(container, data, send);
      });
    });

    container.querySelector("#btn-hanabi-play")?.addEventListener("click", () => {
      if (window._hanabiSelectedCard === null) return;
      const idx = window._hanabiSelectedCard;
      window._hanabiSelectedCard = null;
      send({ type: "game_action", action: "play_card", payload: { card_index: idx } });
    });

    container.querySelector("#btn-hanabi-discard")?.addEventListener("click", () => {
      if (window._hanabiSelectedCard === null) return;
      const idx = window._hanabiSelectedCard;
      window._hanabiSelectedCard = null;
      send({ type: "game_action", action: "discard_card", payload: { card_index: idx } });
    });

    container.querySelectorAll("[data-open-clue]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const tid = btn.dataset.openClue;
        window._hanabiClueTarget = window._hanabiClueTarget === tid ? null : tid;
        window._hanabiSelectedCard = null;
        this.render(container, data, send);
      });
    });

    container.querySelectorAll("[data-close-clue]").forEach((btn) => {
      btn.addEventListener("click", () => {
        window._hanabiClueTarget = null;
        this.render(container, data, send);
      });
    });

    container.querySelectorAll("[data-clue-target]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const targetId = btn.dataset.clueTarget;
        const clueType = btn.dataset.clueType;
        const rawVal = btn.dataset.clueVal;
        const clueVal = clueType === "number" ? Number(rawVal) : rawVal;
        window._hanabiClueTarget = null;
        send({
          type: "game_action",
          action: "give_clue",
          payload: {
            target_player_id: targetId,
            clue_type: clueType,
            clue_value: clueVal,
          },
        });
      });
    });

    container.querySelector("#btn-hanabi-new-round")?.addEventListener("click", () => {
      send({ type: "game_action", action: "new_round", payload: {} });
    });
  },
};
