window._suecaFxPrev = null;

window.SuecaGameView = {
  _triggerFeedback(state) {
    const FX = window.MangueFX;
    if (!FX) return;
    const card = state.current_card;
    const cardSeq = card?.seq ?? null;
    const prevSeq = window._suecaFxPrev;
    window._suecaFxPrev = cardSeq;
    if (prevSeq === null || !cardSeq || cardSeq === prevSeq) return;

    const isFourthKing = Boolean(card.is_fourth_king);
    const isKing = card.rank === "K";
    const isRed = card.color === "red";

    if (isFourthKing) {
      FX.showCardReveal({
        eyebrow: `👑 4º REI • ${card.drawn_by}`,
        value: card.label,
        subtitle: "🔥 VIRE O COPO DO REI INTEIRO!",
        tone: "red",
        onFlipSound: "bustBoom",
        confetti: true,
        flash: "red",
        suspenseMs: 700,
      });
      return;
    }

    FX.showCardReveal({
      eyebrow: `${card.drawn_by} PUXOU`,
      value: `${card.label}`,
      subtitle: `${card.icon} ${card.title} — ${card.rule}`,
      tone: isKing ? "yellow" : isRed ? "pink" : "cyan",
      onFlipSound: isKing ? "drumroll" : card.rank === "A" || card.rank === "J" ? "impact" : "revealOk",
      flash: isKing ? "yellow" : null,
      suspenseMs: 600,
    });
  },

  render(container, data, send) {
    const { match, you } = data;
    const state = match.state;
    const isScreen = Boolean(you.is_screen);
    const card = state.current_card;
    const isMyTurn = state.next_player_id === you.player_id;

    const kingsPips = Array.from({ length: 4 }, (_, i) => {
      const filled = i < state.kings_drawn;
      return `<span class="sueca-king-pip ${filled ? "filled" : ""}">${filled ? "👑" : "·"}</span>`;
    }).join("");

    const cardStageHtml = card
      ? `
        <div class="sueca-active-card ${card.color === "red" ? "is-red" : "is-black"} ${card.is_fourth_king ? "is-fourth-king" : ""}">
          <div class="sueca-card-corner top-left">${card.label}</div>
          <div class="sueca-card-center">
            <div class="sueca-card-big">${card.label}</div>
            <div class="badge ${card.is_fourth_king ? "badge-red" : "badge-yellow"}" style="font-size:0.86rem;margin-top:8px;">
              ${card.icon} ${window.escapeHtml(card.title)}
            </div>
            <p class="sueca-rule-text">${window.escapeHtml(card.is_fourth_king ? "4º REI! Quem tirou vira o Copo do Rei inteiro!" : card.rule)}</p>
            <span class="mono text-muted" style="font-size:0.75rem;margin-top:8px;">Puxada por ${window.escapeHtml(card.drawn_by)}</span>
          </div>
          <div class="sueca-card-corner bottom-right">${card.label}</div>
        </div>
      `
      : `
        <div class="sueca-active-card is-empty">
          <div class="sueca-card-center">
            <div style="font-size:3rem;">👑</div>
            <h3 style="margin-top:6px;">CÍRCULO PRONTO!</h3>
            <p class="text-muted" style="margin-top:6px;">52 cartas no círculo. Toque abaixo para puxar a primeira!</p>
          </div>
        </div>
      `;

    const historyHtml = (state.history || []).length
      ? `
        <div class="cyber-panel" style="margin-top:14px;">
          <span class="eyebrow mono">ÚLTIMAS CARTAS PUXADAS</span>
          <div class="sueca-history-row">
            ${state.history
              .map(
                (h) => `
                <span class="sueca-mini-card ${h.color === "red" ? "is-red" : ""}" title="${window.escapeHtml(h.title)} (${window.escapeHtml(h.drawn_by)})">
                  <strong>${h.label}</strong>
                  <small>${h.icon}</small>
                </span>
              `
              )
              .join("")}
          </div>
        </div>
      `
      : "";

    container.innerHTML = `
      <div class="${isScreen ? "screen-stage" : ""}">
        <!-- Top Status Bar -->
        <div class="cyber-panel sueca-hud" style="margin-bottom:14px;">
          <div class="sueca-hud-block">
            <span class="eyebrow mono" style="margin:0;">COPO DO REI (${state.kings_drawn}/4)</span>
            <div class="sueca-kings-row">${kingsPips}</div>
          </div>
          <div class="sueca-hud-block" style="text-align:center;">
            <span class="eyebrow mono" style="margin:0;">BARALHO</span>
            <strong class="mono" style="font-size:1.25rem;">🃏 ${state.remaining_cards}/52</strong>
          </div>
          ${
            state.question_master
              ? `
                <div class="sueca-hud-block" style="text-align:right;">
                  <span class="eyebrow mono" style="margin:0;">MESTRE PERGUNTAS</span>
                  <span class="badge badge-purple">❓ ${window.escapeHtml(state.question_master)}</span>
                </div>
              `
              : ""
          }
        </div>

        <!-- Active Card Stage -->
        <div class="cyber-panel" style="text-align:center;">
          <div style="margin-bottom:12px;">
            <span class="badge ${isMyTurn ? "badge-yellow" : "badge-cyan"} mono">
              ${
                state.phase === "finished"
                  ? "🏁 BARALHO FINALIZADO"
                  : isMyTurn
                    ? "▶ SUA VEZ DE PUXAR!"
                    : `▶ VEZ DE ${window.escapeHtml(state.next_player_name)}`
              }
            </span>
          </div>

          ${cardStageHtml}

          <div style="display:flex;gap:10px;justify-content:center;flex-wrap:wrap;margin-top:16px;">
            ${
              state.phase === "playing"
                ? `<button id="sueca-draw-btn" class="btn btn-primary btn-lg" style="min-width:220px;flex:1;max-width:360px;">
                     🃏 PUXAR CARTA (${state.remaining_cards})
                   </button>`
                : ""
            }
            <button id="sueca-new-deck" class="btn btn-ghost btn-lg">🔄 Novo Baralho</button>
          </div>
        </div>

        ${historyHtml}
      </div>
    `;

    container.querySelector("#sueca-draw-btn")?.addEventListener("click", () => {
      send({ type: "game_action", action: "draw_card", payload: {} });
    });

    container.querySelector("#sueca-new-deck")?.addEventListener("click", () => {
      if (state.drawn_count === 0 || confirm("Embaralhar um novo baralho de 52 cartas?")) {
        send({ type: "game_action", action: "new_deck", payload: {} });
      }
    });

    this._triggerFeedback(state);
  },
};
