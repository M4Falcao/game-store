window._cmUi = {
  diceSides: 6,
  diceCount: 2,
  customNames: "",
  lastSeq: null,
  timerInterval: null,
};

window.CaixaMesaGameView = {
  _fmtTime(sec) {
    const s = Math.max(0, Math.floor(sec));
    const m = Math.floor(s / 60);
    const r = s % 60;
    return `${String(m).padStart(2, "0")}:${String(r).padStart(2, "0")}`;
  },

  _triggerFeedback(state, container) {
    const FX = window.MangueFX;
    const ui = window._cmUi;
    const seq = state.seq || 0;
    const prevSeq = ui.lastSeq;
    ui.lastSeq = seq;
    if (prevSeq === null || seq === prevSeq || !FX) return;

    const ev = state.last_event;
    if (!ev) return;

    if (ev.type === "dice") {
      FX.diceRoll();
      container.querySelectorAll(".cm-die-face").forEach((el) => FX.pop(el));
    } else if (ev.type === "coin") {
      FX.coinFlip();
      FX.pop(container.querySelector(".cm-coin-result"));
    } else if (ev.type === "pick" && ev.data?.winner) {
      FX.showSplash({
        icon: "🎯",
        title: `${ev.data.winner} COMEÇA!`,
        subtitle: `Sorteado entre ${ev.data.pool_size} participantes`,
        tone: "yellow",
        sound: "victory",
        confetti: true,
        holdMs: 1300,
      });
    } else if (ev.type === "teams") {
      FX.swoosh();
      container.querySelectorAll(".cm-team-box").forEach((el) => FX.pop(el));
    } else if (ev.type === "timer_start") {
      FX.turn();
    }
  },

  render(container, data, send) {
    const ui = window._cmUi;
    if (ui.timerInterval) {
      clearInterval(ui.timerInterval);
      ui.timerInterval = null;
    }

    const { room, match, you } = data;
    const state = match.state;
    const isScreen = Boolean(you.is_screen);
    const myMember = (room.members || []).find((m) => m.player_id === you.player_id);
    const actorName = myMember?.name || "Mesa";
    const onlineNames = (room.members || [])
      .filter((m) => m.is_connected && !m.is_screen)
      .map((m) => m.name);

    const lastRoll = state.last_roll;
    const diceResultHtml = lastRoll
      ? `
        <div class="cm-dice-stage">
          <div class="cm-dice-row">
            ${lastRoll.rolls
              .map((val) => `<div class="cm-die-face"><span>${val}</span><small class="mono">d${lastRoll.sides}</small></div>`)
              .join("")}
          </div>
          <div class="mono" style="font-size:0.86rem;font-weight:800;margin-top:8px;">
            ${lastRoll.count > 1 ? `TOTAL: <span class="badge badge-yellow">${lastRoll.total}</span> • ` : ""}por ${window.escapeHtml(lastRoll.actor)}
          </div>
        </div>
      `
      : `<div class="queue-empty mono" style="padding:18px;">Escolha o dado e toque em ROLAR!</div>`;

    const historyHtml = (state.roll_history || []).length
      ? `<div class="cm-history mono">${state.roll_history
          .slice(0, 5)
          .map((h) => `<span class="badge">${h.count}d${h.sides} → ${h.total}</span>`)
          .join("")}</div>`
      : "";

    const coinHtml = state.last_coin
      ? `<div class="cm-coin-result ${state.last_coin.result === "CARA" ? "is-cara" : "is-coroa"}">
           <span>${state.last_coin.result === "CARA" ? "🟡 CARA" : "🔵 COROA"}</span>
         </div>`
      : `<div class="mono text-muted" style="font-size:0.82rem;">Toque para jogar a moeda</div>`;

    const teamsColors = ["var(--cyan-soft)", "var(--pink-soft)", "var(--green-soft)", "var(--purple-soft)"];
    const teamsHtml = state.last_teams?.teams?.length
      ? `<div class="cm-teams-grid">${state.last_teams.teams
          .map(
            (members, idx) => `
            <div class="cm-team-box" style="background:${teamsColors[idx % teamsColors.length]};">
              <span class="eyebrow mono">TIME ${idx + 1}</span>
              <div style="font-weight:800;margin-top:4px;">${members.map((n) => window.escapeHtml(n)).join(", ")}</div>
            </div>
          `
          )
          .join("")}</div>`
      : "";

    container.innerHTML = `
      <div class="${isScreen ? "screen-stage" : ""} cm-grid">
        <!-- 1. DADOS -->
        <div class="cyber-panel">
          <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:10px;flex-wrap:wrap;">
            <span class="eyebrow mono" style="margin:0;">🎲 DADOS DA MESA</span>
            <button id="cm-btn-screen" class="btn ${isScreen ? "btn-primary" : "btn-ghost"} btn-sm">📺 ${isScreen ? "Sair Tela" : "Tela"}</button>
          </div>
          ${diceResultHtml}
          ${historyHtml}
          <div class="cm-dice-picker" style="margin-top:12px;">
            ${[4, 6, 8, 10, 12, 20, 100]
              .map(
                (s) => `<button type="button" class="btn btn-sm ${ui.diceSides === s ? "btn-primary" : "btn-ghost"}" data-cm-sides="${s}">d${s}</button>`
              )
              .join("")}
          </div>
          <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin-top:10px;flex-wrap:wrap;">
            <div style="display:flex;align-items:center;gap:5px;">
              <span class="mono text-muted" style="font-size:0.74rem;font-weight:700;">QTD:</span>
              ${[1, 2, 3, 4, 6]
                .map(
                  (c) => `<button type="button" class="btn btn-sm ${ui.diceCount === c ? "btn-blue" : "btn-ghost"}" data-cm-count="${c}">${c}×</button>`
                )
                .join("")}
            </div>
            <button id="cm-roll-btn" class="btn btn-green btn-lg" style="flex:1;min-width:160px;">
              🎲 ROLAR ${ui.diceCount}d${ui.diceSides}
            </button>
          </div>
        </div>

        <!-- 2. MOEDA + AMPULHETA -->
        <div class="cm-side-col">
          <div class="cyber-panel" style="text-align:center;">
            <span class="eyebrow mono">🪙 CARA OU COROA</span>
            <div style="margin:12px 0;">${coinHtml}</div>
            <button id="cm-coin-btn" class="btn btn-primary btn-block">JOGAR MOEDA ▸</button>
          </div>

          <div class="cyber-panel" style="text-align:center;">
            <span class="eyebrow mono">⏳ AMPULHETA SINCRONIZADA</span>
            <div id="cm-timer-display" class="cm-timer-big mono">${this._fmtTime(state.timer_remaining)}</div>
            <div style="display:flex;justify-content:center;gap:6px;flex-wrap:wrap;margin:10px 0;">
              ${[30, 60, 90, 120, 300]
                .map(
                  (d) => `<button type="button" class="btn btn-sm ${state.timer_duration === d ? "btn-yellow" : "btn-ghost"}" data-cm-timer="${d}">${d >= 60 ? `${d / 60}m` : `${d}s`}</button>`
                )
                .join("")}
            </div>
            <div style="display:flex;gap:8px;justify-content:center;">
              <button id="cm-timer-start" class="btn btn-green" style="flex:1;">▶ INICIAR</button>
              <button id="cm-timer-reset" class="btn btn-ghost">↺</button>
            </div>
          </div>
        </div>

        <!-- 3. SORTEIOS & TIMES -->
        <div class="cyber-panel cm-full-span">
          <span class="eyebrow mono">🎯 QUEM COMEÇA & SEPARADOR DE TIMES</span>
          <input
            type="text"
            id="cm-names-input"
            class="cyber-input"
            placeholder="Nomes separados por vírgula (vazio = usa quem está online na sala)"
            value="${window.escapeHtml(ui.customNames)}"
            style="margin-top:6px;"
          />
          <p class="text-muted mono" style="font-size:0.74rem;margin-top:6px;">
            Na sala agora: ${onlineNames.length ? window.escapeHtml(onlineNames.join(", ")) : "digite os nomes acima"}
          </p>
          <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:12px;">
            <button id="cm-pick-first" class="btn btn-primary">🎯 Quem Começa?</button>
            <button class="btn btn-blue btn-sm" data-cm-teams="2">⚔️ 2 Times</button>
            <button class="btn btn-purple btn-sm" data-cm-teams="3">⚔️ 3 Times</button>
            <button class="btn btn-pink btn-sm" data-cm-teams="4">⚔️ 4 Times</button>
          </div>
          ${state.last_pick ? `<div class="badge badge-yellow" style="margin-top:12px;font-size:0.86rem;">🎯 Começa: ${window.escapeHtml(state.last_pick.winner)}</div>` : ""}
          ${teamsHtml}
        </div>
      </div>
    `;

    // Live countdown interval
    if (state.timer_running && state.timer_remaining > 0) {
      let rem = state.timer_remaining;
      ui.timerInterval = setInterval(() => {
        rem = Math.max(0, rem - 1);
        const el = container.querySelector("#cm-timer-display");
        if (el) el.textContent = this._fmtTime(rem);
        if (rem <= 5 && rem > 0 && window.MangueFX) window.MangueFX.tick();
        if (rem === 0) {
          if (window.MangueFX) {
            window.MangueFX.bluffAlert();
            window.MangueFX.screenFlash("red");
          }
          clearInterval(ui.timerInterval);
          ui.timerInterval = null;
        }
      }, 1000);
    }

    const getPoolNames = () => {
      const raw = (container.querySelector("#cm-names-input")?.value || "").trim();
      ui.customNames = raw;
      if (raw) {
        return raw.split(/[,;\n]+/).map((s) => s.trim()).filter(Boolean);
      }
      return onlineNames;
    };

    container.querySelectorAll("[data-cm-sides]").forEach((btn) => {
      btn.addEventListener("click", () => {
        ui.diceSides = Number(btn.dataset.cmSides);
        this.render(container, data, send);
      });
    });

    container.querySelectorAll("[data-cm-count]").forEach((btn) => {
      btn.addEventListener("click", () => {
        ui.diceCount = Number(btn.dataset.cmCount);
        this.render(container, data, send);
      });
    });

    container.querySelector("#cm-roll-btn")?.addEventListener("click", () => {
      send({
        type: "game_action",
        action: "roll_dice",
        payload: { sides: ui.diceSides, count: ui.diceCount, actor_name: actorName },
      });
    });

    container.querySelector("#cm-coin-btn")?.addEventListener("click", () => {
      send({ type: "game_action", action: "flip_coin", payload: { actor_name: actorName } });
    });

    container.querySelector("#cm-pick-first")?.addEventListener("click", () => {
      send({ type: "game_action", action: "pick_first", payload: { names: getPoolNames() } });
    });

    container.querySelectorAll("[data-cm-teams]").forEach((btn) => {
      btn.addEventListener("click", () => {
        send({
          type: "game_action",
          action: "split_teams",
          payload: { names: getPoolNames(), num_teams: Number(btn.dataset.cmTeams) },
        });
      });
    });

    container.querySelectorAll("[data-cm-timer]").forEach((btn) => {
      btn.addEventListener("click", () => {
        send({
          type: "game_action",
          action: "timer_reset",
          payload: { duration: Number(btn.dataset.cmTimer) },
        });
      });
    });

    container.querySelector("#cm-timer-start")?.addEventListener("click", () => {
      send({
        type: "game_action",
        action: "timer_start",
        payload: { duration: state.timer_duration || 60 },
      });
    });

    container.querySelector("#cm-timer-reset")?.addEventListener("click", () => {
      send({
        type: "game_action",
        action: "timer_reset",
        payload: { duration: state.timer_duration || 60 },
      });
    });

    container.querySelector("#cm-btn-screen")?.addEventListener("click", () => {
      send({ type: "toggle_screen" });
    });

    this._triggerFeedback(state, container);
  },
};
