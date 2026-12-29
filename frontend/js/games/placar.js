window._placarUi = {
  step: 1,
  customStep: "",
  sortByScore: false,
  showSavePanel: false,
  showSavedPanel: false,
  savedBoards: [],
  loadedOnce: false,
  lastSeq: null,
};

window.PlacarGameView = {
  async _fetchSaved(container, data, send) {
    try {
      const res = await fetch("/api/scoreboards");
      if (res.ok) {
        const payload = await res.json();
        window._placarUi.savedBoards = payload.scoreboards || [];
        window._placarUi.loadedOnce = true;
        if (window._placarUi.showSavedPanel) {
          this.render(container, data, send);
        } else {
          const badge = container.querySelector("#placar-saved-count");
          if (badge) badge.textContent = String(window._placarUi.savedBoards.length);
        }
      }
    } catch (_) {}
  },

  _triggerFeedback(state, container) {
    const FX = window.MangueFX;
    const ui = window._placarUi;
    const seq = state.seq || 0;
    const prevSeq = ui.lastSeq;
    ui.lastSeq = seq;
    if (prevSeq === null || seq === prevSeq || !FX) return;

    const lc = state.last_change;
    if (!lc) return;
    if (lc.type === "score") {
      if (lc.delta > 0) FX.place();
      else FX.click();
      const scoreEl = container.querySelector(`[data-score-val="${lc.entry_id}"]`);
      FX.pop(scoreEl);
    } else if (lc.type === "add") {
      FX.cardFlip();
    } else if (lc.type === "load") {
      FX.swoosh();
    } else if (lc.type === "save") {
      FX.vote();
    } else if (lc.type === "reset" || lc.type === "clear") {
      FX.swoosh();
    }
  },

  render(container, data, send) {
    const { room, match, you } = data;
    const state = match.state;
    const ui = window._placarUi;
    const isScreen = Boolean(you.is_screen);
    const entries = state.entries || [];

    if (!ui.loadedOnce) {
      ui.loadedOnce = true;
      this._fetchSaved(container, data, send);
    }

    const activeStep = ui.customStep !== "" ? Math.max(1, parseInt(ui.customStep, 10) || 1) : ui.step;

    // Determine leaders for medals
    const maxScore = entries.length ? Math.max(...entries.map((e) => Number(e.score || 0))) : 0;
    const displayEntries = ui.sortByScore
      ? [...entries].sort((a, b) => Number(b.score || 0) - Number(a.score || 0))
      : entries;

    // Online room members not yet in entries (optional 1-tap quick-add)
    const existingNames = new Set(entries.map((e) => e.name.trim().toLowerCase()));
    const quickMembers = (room.members || []).filter(
      (m) => m.is_connected && !m.is_screen && !existingNames.has(m.name.trim().toLowerCase())
    );

    const savedCount = ui.savedBoards.length;

    // 1. Save Drawer
    const saveDrawerHtml = ui.showSavePanel
      ? `
        <div class="cyber-panel placar-drawer" style="margin-bottom:14px;background:var(--yellow-soft);">
          <span class="eyebrow mono">SALVAR PLACAR ATUAL</span>
          <form id="placar-save-form" class="placar-inline-form">
            <input
              type="text"
              id="placar-save-name"
              class="cyber-input"
              placeholder="Ex: Truco de Sexta, Catan, Uno..."
              maxlength="80"
              value="${window.escapeHtml(state.board_name || "")}"
              required
            />
            <button type="submit" class="btn btn-green">💾 SALVAR</button>
          </form>
          <p class="text-muted mono" style="font-size:0.74rem;margin-top:6px;">
            Se já existir um placar com o mesmo nome, ele será atualizado.
          </p>
        </div>
      `
      : "";

    // 2. Saved Scoreboards Drawer
    let savedDrawerHtml = "";
    if (ui.showSavedPanel) {
      const listHtml = ui.savedBoards.length
        ? ui.savedBoards
            .map((b) => {
              const preview = (b.entries || [])
                .slice(0, 5)
                .map((e) => `${window.escapeHtml(e.name)}: <strong>${e.score}</strong>`)
                .join(" • ");
              const more = (b.entries || []).length > 5 ? ` +${b.entries.length - 5}` : "";
              return `
                <div class="placar-saved-row">
                  <div style="min-width:0;flex:1;">
                    <div class="player-name">${window.escapeHtml(b.name)}</div>
                    <div class="text-muted mono" style="font-size:0.75rem;margin-top:2px;">
                      ${preview || "Sem pessoas"}${more}
                    </div>
                  </div>
                  <div class="player-row-actions">
                    <button class="btn btn-primary btn-sm" data-load-board="${b.id}">CARREGAR ▸</button>
                    <button class="btn btn-danger btn-icon" data-delete-board="${b.id}" title="Apagar placar salvo">🗑</button>
                  </div>
                </div>
              `;
            })
            .join("")
        : `<div class="queue-empty mono" style="padding:18px;">Nenhum placar salvo ainda. Clique em 💾 Salvar para guardar o placar atual.</div>`;

      savedDrawerHtml = `
        <div class="cyber-panel placar-drawer" style="margin-bottom:14px;background:var(--purple-soft);">
          <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px;">
            <span class="eyebrow mono" style="margin:0;">PLACARES SALVOS (${savedCount})</span>
            <button id="placar-close-saved" class="btn btn-ghost btn-sm">✕ Fechar</button>
          </div>
          <div class="placar-saved-list">${listHtml}</div>
        </div>
      `;
    }

    // 3. Scoreboard Entries
    const rowsHtml = displayEntries.length
      ? displayEntries
          .map((e, idx) => {
            const score = Number(e.score || 0);
            const isLeader = maxScore > 0 && score === maxScore;
            const rankBadge = ui.sortByScore
              ? idx === 0 && maxScore > 0
                ? "🥇"
                : idx === 1 && score > 0
                  ? "🥈"
                  : idx === 2 && score > 0
                    ? "🥉"
                    : `#${idx + 1}`
              : isLeader
                ? "👑"
                : `#${idx + 1}`;

            return `
              <div class="placar-row ${isLeader ? "is-leader" : ""}">
                <div class="placar-row-left">
                  <span class="placar-rank mono">${rankBadge}</span>
                  <span class="color-dot" style="background:${window.escapeHtml(e.color || "#ffd23f")};"></span>
                  <span class="placar-name">${window.escapeHtml(e.name)}</span>
                </div>

                <div class="placar-row-right">
                  <div class="placar-score-val" data-score-val="${e.id}">${score}</div>
                  ${
                    isScreen
                      ? ""
                      : `
                        <div class="placar-controls">
                          <button class="btn btn-danger placar-btn-step" data-sub-entry="${e.id}" title="Subtrair ${activeStep}">−${activeStep}</button>
                          <button class="btn btn-green placar-btn-step" data-add-entry="${e.id}" title="Somar ${activeStep}">+${activeStep}</button>
                          <button class="btn btn-ghost btn-icon" data-remove-entry="${e.id}" title="Remover pessoa">✕</button>
                        </div>
                      `
                  }
                </div>
              </div>
            `;
          })
          .join("")
      : `
        <div class="queue-empty">
          Adicione os nomes das pessoas acima para começar a contar os pontos!
        </div>
      `;

    const quickAddHtml =
      !isScreen && quickMembers.length > 0
        ? `
          <div class="placar-quick-members">
            <span class="mono text-muted" style="font-size:0.72rem;">NA SALA:</span>
            ${quickMembers
              .map(
                (m) =>
                  `<button type="button" class="pool-pill" data-quick-add="${window.escapeHtml(m.name)}"><span class="pool-pill-plus">+</span>${window.escapeHtml(m.name)}</button>`
              )
              .join("")}
          </div>
        `
        : "";

    container.innerHTML = `
      <div class="${isScreen ? "screen-stage" : ""}">
        <!-- Top Toolbar -->
        <div class="placar-toolbar cyber-panel">
          <div class="placar-toolbar-title">
            <span class="badge badge-yellow mono">📋 ${window.escapeHtml(state.board_name || "PLACAR LIVRE")}</span>
            <span class="mono text-muted" style="font-size:0.75rem;">${entries.length} ${entries.length === 1 ? "pessoa" : "pessoas"}</span>
          </div>
          <div class="placar-toolbar-actions">
            <button id="placar-btn-save" class="btn btn-yellow btn-sm">💾 Salvar</button>
            <button id="placar-btn-saved" class="btn btn-purple btn-sm">📂 Salvos (<span id="placar-saved-count">${savedCount}</span>)</button>
            <button id="placar-btn-sort" class="btn ${ui.sortByScore ? "btn-blue" : "btn-ghost"} btn-sm" title="Ordenar por pontuação">
              ${ui.sortByScore ? "🏆 Ranking" : "↕ Ordem"}
            </button>
            ${
              entries.length > 0 && !isScreen
                ? `<button id="placar-btn-reset" class="btn btn-ghost btn-sm" title="Zerar todos os pontos">🔄 Zerar</button>`
                : ""
            }
            <button id="placar-btn-screen" class="btn ${isScreen ? "btn-primary" : "btn-ghost"} btn-sm" title="Alternar Modo Tela (TV)">
              📺 ${isScreen ? "Sair Tela" : "Tela"}
            </button>
          </div>
        </div>

        ${saveDrawerHtml}
        ${savedDrawerHtml}

        ${
          isScreen
            ? ""
            : `
              <!-- Add Person & Step Selector -->
              <div class="cyber-panel" style="margin-bottom:14px;">
                <form id="placar-add-form" class="placar-inline-form">
                  <input
                    type="text"
                    id="placar-input-name"
                    class="cyber-input"
                    placeholder="Nome da pessoa..."
                    maxlength="40"
                    autocomplete="off"
                    required
                  />
                  <button type="submit" class="btn btn-primary">+ ADICIONAR</button>
                </form>
                ${quickAddHtml}

                <div class="placar-step-bar">
                  <span class="mono text-muted" style="font-size:0.74rem;font-weight:700;">PONTOS POR TOQUE:</span>
                  <div class="placar-step-pills">
                    ${[1, 5, 10, 50]
                      .map(
                        (s) => `
                          <button type="button" class="btn btn-sm ${ui.customStep === "" && ui.step === s ? "btn-primary" : "btn-ghost"}" data-set-step="${s}">
                            ±${s}
                          </button>
                        `
                      )
                      .join("")}
                    <input
                      type="number"
                      id="placar-custom-step"
                      class="placar-step-input mono"
                      min="1"
                      max="10000"
                      placeholder="Outro"
                      value="${window.escapeHtml(ui.customStep)}"
                      title="Valor personalizado"
                    />
                  </div>
                </div>
              </div>
            `
        }

        <!-- Scoreboard List -->
        <div class="placar-list">
          ${rowsHtml}
        </div>
      </div>
    `;

    // --- Event Listeners ---
    container.querySelector("#placar-add-form")?.addEventListener("submit", (e) => {
      e.preventDefault();
      const input = container.querySelector("#placar-input-name");
      const name = (input?.value || "").trim();
      if (!name) return;
      send({ type: "game_action", action: "add_entry", payload: { name } });
      if (input) input.value = "";
    });

    container.querySelectorAll("[data-quick-add]").forEach((btn) => {
      btn.addEventListener("click", () => {
        send({ type: "game_action", action: "add_entry", payload: { name: btn.dataset.quickAdd } });
      });
    });

    container.querySelectorAll("[data-set-step]").forEach((btn) => {
      btn.addEventListener("click", () => {
        ui.step = Number(btn.dataset.setStep) || 1;
        ui.customStep = "";
        this.render(container, data, send);
      });
    });

    container.querySelector("#placar-custom-step")?.addEventListener("input", (e) => {
      const val = e.target.value.trim();
      ui.customStep = val;
      const stepVal = val !== "" ? Math.max(1, parseInt(val, 10) || 1) : ui.step;
      container.querySelectorAll("[data-sub-entry]").forEach((b) => {
        b.textContent = `−${stepVal}`;
      });
      container.querySelectorAll("[data-add-entry]").forEach((b) => {
        b.textContent = `+${stepVal}`;
      });
    });

    container.querySelectorAll("[data-add-entry]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const stepVal = ui.customStep !== "" ? Math.max(1, parseInt(ui.customStep, 10) || 1) : ui.step;
        send({
          type: "game_action",
          action: "adjust_score",
          payload: { entry_id: btn.dataset.addEntry, delta: stepVal },
        });
      });
    });

    container.querySelectorAll("[data-sub-entry]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const stepVal = ui.customStep !== "" ? Math.max(1, parseInt(ui.customStep, 10) || 1) : ui.step;
        send({
          type: "game_action",
          action: "adjust_score",
          payload: { entry_id: btn.dataset.subEntry, delta: -stepVal },
        });
      });
    });

    container.querySelectorAll("[data-remove-entry]").forEach((btn) => {
      btn.addEventListener("click", () => {
        send({
          type: "game_action",
          action: "remove_entry",
          payload: { entry_id: btn.dataset.removeEntry },
        });
      });
    });

    container.querySelector("#placar-btn-sort")?.addEventListener("click", () => {
      ui.sortByScore = !ui.sortByScore;
      this.render(container, data, send);
    });

    container.querySelector("#placar-btn-reset")?.addEventListener("click", () => {
      if (confirm("Zerar a pontuação de todas as pessoas para 0?")) {
        send({ type: "game_action", action: "reset_scores", payload: {} });
      }
    });

    container.querySelector("#placar-btn-screen")?.addEventListener("click", () => {
      send({ type: "toggle_screen" });
    });

    container.querySelector("#placar-btn-save")?.addEventListener("click", () => {
      ui.showSavePanel = !ui.showSavePanel;
      ui.showSavedPanel = false;
      this.render(container, data, send);
      if (ui.showSavePanel) {
        container.querySelector("#placar-save-name")?.focus();
      }
    });

    container.querySelector("#placar-btn-saved")?.addEventListener("click", () => {
      ui.showSavedPanel = !ui.showSavedPanel;
      ui.showSavePanel = false;
      this.render(container, data, send);
      if (ui.showSavedPanel) {
        this._fetchSaved(container, data, send);
      }
    });

    container.querySelector("#placar-close-saved")?.addEventListener("click", () => {
      ui.showSavedPanel = false;
      this.render(container, data, send);
    });

    container.querySelector("#placar-save-form")?.addEventListener("submit", async (e) => {
      e.preventDefault();
      const input = container.querySelector("#placar-save-name");
      const name = (input?.value || "").trim();
      if (!name) return;
      try {
        const res = await fetch("/api/scoreboards", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ name, entries }),
        });
        if (!res.ok) {
          const err = await res.json().catch(() => ({}));
          alert(err.detail || "Erro ao salvar placar.");
          return;
        }
        ui.showSavePanel = false;
        send({ type: "game_action", action: "set_board_name", payload: { name } });
        await this._fetchSaved(container, data, send);
        if (window.MangueFX) {
          window.MangueFX.showSplash({
            icon: "💾",
            title: "PLACAR SALVO!",
            subtitle: name,
            tone: "green",
            sound: "vote",
            holdMs: 950,
          });
        }
      } catch (_) {
        alert("Não foi possível salvar o placar.");
      }
    });

    container.querySelectorAll("[data-load-board]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const board = ui.savedBoards.find((b) => b.id === btn.dataset.loadBoard);
        if (!board) return;
        ui.showSavedPanel = false;
        send({
          type: "game_action",
          action: "load_board",
          payload: { name: board.name, entries: board.entries || [] },
        });
      });
    });

    container.querySelectorAll("[data-delete-board]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const board = ui.savedBoards.find((b) => b.id === btn.dataset.deleteBoard);
        if (!board || !confirm(`Apagar o placar salvo "${board.name}"?`)) return;
        try {
          const res = await fetch(`/api/scoreboards/${encodeURIComponent(board.id)}`, {
            method: "DELETE",
          });
          if (res.ok) {
            ui.savedBoards = ui.savedBoards.filter((b) => b.id !== board.id);
            this.render(container, data, send);
          }
        } catch (_) {}
      });
    });

    this._triggerFeedback(state, container);
  },
};
