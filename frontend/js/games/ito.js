window._itoHideSecret = false;
window._itoFxPrev = null;

window.ItoGameView = {
  _triggerFeedback(state, playerMap, container) {
    const FX = window.MangueFX;
    if (!FX) return;
    const revMap = state.revealed_numbers || {};
    const revKeys = Object.keys(revMap);
    const errCount = (state.error_indices || []).length;
    const queueKey = (state.ordered_ids || []).join(",");
    const prev = window._itoFxPrev;
    window._itoFxPrev = {
      round: state.round_number,
      theme: state.theme,
      phase: state.phase,
      result: state.result,
      revKeys,
      errCount,
      queueKey,
    };
    if (!prev) return;

    // Newly revealed player card (single-step suspense flip!)
    const newlyRevealed = revKeys.filter((pid) => !prev.revKeys.includes(pid));
    if (newlyRevealed.length === 1 && state.round_number === prev.round) {
      const pid = newlyRevealed[0];
      const name = playerMap[pid]?.name || "Jogador";
      const num = revMap[pid];
      const isErr = errCount > prev.errCount;
      const isVictoryNow = state.phase === "finished" && state.result === "victory";
      FX.showCardReveal({
        eyebrow: `CARTA DE ${name}`,
        value: String(num),
        subtitle: isErr
          ? "✕ FORA DE ORDEM!"
          : isVictoryNow
            ? "🏆 ORDEM PERFEITA!"
            : "✔ NA ORDEM CERTA!",
        tone: isErr ? "red" : isVictoryNow ? "yellow" : "green",
        onFlipSound: isErr ? "bustBoom" : isVictoryNow ? "victory" : "revealOk",
        confetti: isVictoryNow,
        flash: isErr ? "red" : isVictoryNow ? "yellow" : "green",
        suspenseMs: 380,
        holdMs: isVictoryNow || isErr ? 1400 : 1050,
      });
      return;
    }

    if (state.phase === "finished" && prev.phase !== "finished") {
      if (state.result === "victory") {
        FX.showSplash({
          icon: "🏆",
          title: "ORDEM PERFEITA!",
          subtitle: "Vocês venceram a rodada!",
          tone: "green",
          sound: "victory",
          confetti: true,
          flash: "green",
          holdMs: 1500,
        });
      } else {
        FX.showSplash({
          icon: "💥",
          title: "FORA DE ORDEM!",
          subtitle: "Quase! Tentem outra rodada.",
          tone: "red",
          sound: "defeat",
          flash: "red",
          holdMs: 1400,
        });
        FX.shake(container.querySelector(".result-banner"));
      }
      return;
    }

    if (state.theme !== prev.theme || state.round_number !== prev.round) {
      FX.swoosh();
      FX.pop(container.querySelector(".ito-theme-card, .screen-theme-hero"));
      return;
    }
    if (queueKey !== prev.queueKey) {
      FX.place();
    }
  },

  render(container, data, send) {
    const { match, you } = data;
    const state = match.state;
    const playerMap = {};
    state.players.forEach((p) => {
      playerMap[p.id] = p;
    });

    const isOrdering = state.phase === "ordering";
    const isFinished = state.phase === "finished";
    const myNumber = state.my_number;
    const isScreenMode = Boolean(you.is_screen);
    const errorSet = new Set(state.error_indices || []);

    // 1. Victory / Defeat banner
    let resultBannerHtml = "";
    if (isFinished) {
      const victory = state.result === "victory";
      resultBannerHtml = `
        <div class="result-banner ${victory ? "" : "defeat"}">
          <h3 class="${victory ? "text-green" : "text-red"}">
            ${victory ? "✔ VITÓRIA! ORDEM PERFEITA" : "✕ FORA DE ORDEM"}
          </h3>
          ${
            you.is_host
              ? `<button id="ito-btn-new-round" class="btn btn-green" style="margin-top:12px;">NOVA RODADA ▸</button>`
              : `<p class="text-muted mono" style="margin-top:8px;font-size:0.8rem;">Aguardando o Mestre...</p>`
          }
        </div>
      `;
    }

    // 2. Top section: Screen Mode (TV hero theme, no secret number) vs Player Mode
    let topSectionHtml = "";
    if (isScreenMode) {
      topSectionHtml = `
        <div class="cyber-panel screen-theme-hero">
          <div style="display:flex;justify-content:center;align-items:center;gap:10px;flex-wrap:wrap;">
            <span class="badge badge-cyan mono">📺 MODO TELA • RODADA #${state.round_number}</span>
            ${
              you.is_host && isOrdering
                ? `<button id="ito-btn-random-theme" class="btn btn-yellow btn-sm">🎲 NOVO TEMA</button>`
                : ""
            }
          </div>
          <div class="ito-theme-text">${window.escapeHtml(state.theme)}</div>
        </div>
      `;
    } else {
      const secretCardHtml = myNumber !== null && myNumber !== undefined
        ? `
          <div class="secret-card" id="ito-toggle-secret" title="Toque para ocultar ou mostrar">
            <div>
              <span class="eyebrow mono">SEU NÚMERO</span>
              <div class="${window._itoHideSecret ? "secret-masked" : "secret-number-big"}">
                ${window._itoHideSecret ? "•••" : myNumber}
              </div>
            </div>
            <span class="secret-tap-hint">${window._itoHideSecret ? "👁 MOSTRAR" : "🙈 OCULTAR"}</span>
          </div>
        `
        : `
          <div class="cyber-panel" style="display:flex;align-items:center;justify-content:center;">
            <span class="mono text-muted" style="font-size:0.85rem;">Espectador</span>
          </div>
        `;

      const themeCardHtml = `
        <div class="cyber-panel ito-theme-card">
          <div class="ito-theme-header">
            <span class="eyebrow mono" style="margin:0;">RODADA #${state.round_number}</span>
            ${
              you.is_host && isOrdering
                ? `<button id="ito-btn-random-theme" class="btn btn-yellow btn-sm">🎲 NOVO TEMA</button>`
                : ""
            }
          </div>
          <div class="ito-theme-text">${window.escapeHtml(state.theme)}</div>
        </div>
      `;

      topSectionHtml = `<div class="ito-top-grid">${secretCardHtml}${themeCardHtml}</div>`;
    }

    // 3. Unplaced players as clean tappable pills
    let poolSectionHtml = "";
    if (state.unplaced_ids.length > 0) {
      const pillsHtml = state.unplaced_ids
        .map((pid) => {
          const p = playerMap[pid];
          if (!p) return "";
          const revNum = state.revealed_numbers[pid];
          if (isOrdering && !isScreenMode) {
            return `
              <button class="pool-pill" data-add-queue="${pid}">
                <span class="pool-pill-plus">+</span>
                <span>${window.escapeHtml(p.name)}</span>
              </button>
            `;
          }
          return `
            <span class="pool-pill" style="cursor:default;">
              <span>${window.escapeHtml(p.name)}</span>
              ${revNum !== undefined ? `<strong class="text-cyan mono">${revNum}</strong>` : ""}
            </span>
          `;
        })
        .join("");

      poolSectionHtml = `
        <div class="cyber-panel ito-pool-bar">
          <span class="eyebrow mono">${
            isScreenMode
              ? `AGUARDANDO ENTRAR NA FILA (${state.unplaced_ids.length})`
              : `TOQUE PARA ADICIONAR À FILA (${state.unplaced_ids.length})`
          }</span>
          <div class="ito-pool-pills">${pillsHtml}</div>
        </div>
      `;
    }

    // 4. Ordered Queue
    const canReorder = isOrdering && !isScreenMode;
    const queueHtml = state.ordered_ids.length
      ? state.ordered_ids
          .map((pid, idx) => {
            const p = playerMap[pid];
            if (!p) return "";
            const isRevealed = state.revealed_numbers[pid] !== undefined;
            const isError = errorSet.has(idx);
            const itemClass = isRevealed ? (isError ? "revealed-err" : "revealed-ok") : "";

            const controlsHtml = canReorder
              ? `
                <div class="queue-controls">
                  <button class="btn btn-ghost btn-icon" data-move-up="${pid}" data-idx="${idx}" ${idx === 0 ? "disabled" : ""} title="Subir">▲</button>
                  <button class="btn btn-ghost btn-icon" data-move-down="${pid}" data-idx="${idx}" ${idx === state.ordered_ids.length - 1 ? "disabled" : ""} title="Descer">▼</button>
                  <button class="btn btn-danger btn-icon" data-remove-queue="${pid}" title="Tirar da fila">✕</button>
                </div>
              `
              : "";

            return `
              <div class="queue-item ${itemClass}" draggable="${canReorder ? "true" : "false"}" data-queue-pid="${pid}" data-queue-idx="${idx}">
                <span class="queue-rank">${idx + 1}</span>
                <div class="queue-info">
                  <div class="player-name">${window.escapeHtml(p.name)}</div>
                </div>
                ${
                  isRevealed
                    ? `<span class="queue-number-badge">${state.revealed_numbers[pid]}</span>`
                    : isScreenMode
                      ? `<span class="badge badge-cyan mono">?</span>`
                      : ""
                }
                ${controlsHtml}
              </div>
            `;
          })
          .join("")
      : `<div class="queue-empty">${
          isScreenMode
            ? "Fila vazia — aguardando os jogadores montarem a ordem."
            : "Fila vazia — toque nos nomes acima para começar a ordenar."
        }</div>`;

    // 5. Host reveal bar
    let hostControlsHtml = "";
    if (you.is_host && !isFinished) {
      const canReveal = state.ordered_ids.length > 0;
      hostControlsHtml = `
        <div class="host-action-bar">
          ${isOrdering ? `<button id="ito-btn-clear" class="btn btn-ghost btn-sm" ${canReveal ? "" : "disabled"}>Limpar</button>` : ""}
          <button id="ito-btn-reveal-next" class="btn btn-yellow" ${canReveal ? "" : "disabled"}>
            Revelar próximo (${state.revealed_count}/${state.ordered_ids.length})
          </button>
          <button id="ito-btn-reveal-all" class="btn btn-primary" ${canReveal ? "" : "disabled"}>
            Revelar tudo
          </button>
        </div>
      `;
    }

    container.innerHTML = `
      <div class="${isScreenMode ? "screen-stage" : ""}">
        ${resultBannerHtml}
        ${topSectionHtml}
        ${!isScreenMode ? poolSectionHtml : ""}

        <div class="cyber-panel">
          <div class="queue-header">
            <span class="eyebrow mono" style="margin:0;">FILA: MENOR (1) ➔ MAIOR (100)</span>
            <span class="badge badge-cyan mono">${state.ordered_ids.length}/${state.players.length}</span>
          </div>
          <div class="queue-list" id="ito-queue-list">${queueHtml}</div>
          ${hostControlsHtml}
        </div>

        ${isScreenMode && poolSectionHtml ? `<div style="margin-top:14px;">${poolSectionHtml}</div>` : ""}
      </div>
    `;

    // Bind events
    container.querySelector("#ito-toggle-secret")?.addEventListener("click", () => {
      window._itoHideSecret = !window._itoHideSecret;
      this.render(container, data, send);
    });

    container.querySelector("#ito-btn-random-theme")?.addEventListener("click", () => {
      send({ type: "game_action", action: "change_theme", payload: {} });
    });

    container.querySelectorAll("[data-add-queue]").forEach((btn) => {
      btn.addEventListener("click", () => {
        send({
          type: "game_action",
          action: "add_to_queue",
          payload: { target_player_id: btn.dataset.addQueue },
        });
      });
    });

    container.querySelectorAll("[data-remove-queue]").forEach((btn) => {
      btn.addEventListener("click", () => {
        send({
          type: "game_action",
          action: "remove_from_queue",
          payload: { target_player_id: btn.dataset.removeQueue },
        });
      });
    });

    container.querySelectorAll("[data-move-up]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const idx = Number(btn.dataset.idx);
        send({
          type: "game_action",
          action: "move_in_queue",
          payload: { target_player_id: btn.dataset.moveUp, new_index: idx - 1 },
        });
      });
    });

    container.querySelectorAll("[data-move-down]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const idx = Number(btn.dataset.idx);
        send({
          type: "game_action",
          action: "move_in_queue",
          payload: { target_player_id: btn.dataset.moveDown, new_index: idx + 1 },
        });
      });
    });

    if (canReorder) {
      let draggedPid = null;
      container.querySelectorAll(".queue-item[draggable='true']").forEach((el) => {
        el.addEventListener("dragstart", () => {
          draggedPid = el.dataset.queuePid;
          el.classList.add("dragging");
        });
        el.addEventListener("dragend", () => {
          el.classList.remove("dragging");
          container.querySelectorAll(".drag-over").forEach((x) => x.classList.remove("drag-over"));
        });
        el.addEventListener("dragover", (e) => {
          e.preventDefault();
          el.classList.add("drag-over");
        });
        el.addEventListener("dragleave", () => {
          el.classList.remove("drag-over");
        });
        el.addEventListener("drop", (e) => {
          e.preventDefault();
          el.classList.remove("drag-over");
          const targetIdx = Number(el.dataset.queueIdx);
          if (draggedPid && draggedPid !== el.dataset.queuePid) {
            send({
              type: "game_action",
              action: "move_in_queue",
              payload: { target_player_id: draggedPid, new_index: targetIdx },
            });
          }
        });
      });
    }

    container.querySelector("#ito-btn-clear")?.addEventListener("click", () => {
      send({ type: "game_action", action: "clear_queue", payload: {} });
    });

    container.querySelector("#ito-btn-reveal-next")?.addEventListener("click", () => {
      send({ type: "game_action", action: "reveal_next", payload: {} });
    });

    container.querySelector("#ito-btn-reveal-all")?.addEventListener("click", () => {
      send({ type: "game_action", action: "reveal_all", payload: {} });
    });

    container.querySelector("#ito-btn-new-round")?.addEventListener("click", () => {
      send({ type: "game_action", action: "new_round", payload: {} });
    });

    this._triggerFeedback(state, playerMap, container);
  },
};
