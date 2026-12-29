window._parlHideSecret = false;
window._parlFxPrev = null;

window.ParlamentoGameView = {
  _triggerFeedback(state, you) {
    const FX = window.MangueFX;
    if (!FX) return;
    const prev = window._parlFxPrev;
    const enactedSeq = state.last_enacted?.seq ?? null;
    window._parlFxPrev = {
      phase: state.phase,
      enactedSeq,
      deadCount: (state.dead_ids || []).length,
    };
    if (!prev) return;

    if (state.phase === "finished" && prev.phase !== "finished") {
      const refWon = state.winner === "reformist";
      const mySide = state.my_role === "reformist" ? "reformist" : "infiltrator";
      const iWon = you.is_screen || !state.my_role || state.winner === mySide;
      FX.showCardReveal({
        eyebrow: "FIM DA LEGISLATURA",
        value: refWon ? "🔵 REFORMISTAS" : "🔴 INFILTRADOS",
        subtitle: state.win_reason || "",
        tone: refWon ? "cyan" : "red",
        onFlipSound: iWon ? "victory" : "defeat",
        confetti: iWon,
        flash: refWon ? "cyan" : "red",
        suspenseMs: 650,
      });
      return;
    }

    if (enactedSeq && enactedSeq !== prev.enactedSeq && state.last_enacted) {
      const isRef = state.last_enacted.law === "reformist";
      FX.showCardReveal({
        eyebrow: state.last_enacted.chaos ? "⚡ LEI DO CAOS" : "NOVA LEI APROVADA",
        value: isRef ? "🔵 REFORMISTA" : "🔴 AUTORITÁRIA",
        subtitle: isRef
          ? `Trilha Reformista: ${state.reformist_laws}/5`
          : `Trilha Autoritária: ${state.authoritarian_laws}/6`,
        tone: isRef ? "cyan" : "red",
        onFlipSound: isRef ? "revealOk" : "bustBoom",
        flash: isRef ? "cyan" : "red",
        suspenseMs: 620,
      });
      return;
    }

    if ((state.dead_ids || []).length > prev.deadCount) {
      FX.showSplash({
        icon: "⚖️",
        title: "MANDATO CASSADO!",
        subtitle: state.last_event || "",
        tone: "red",
        sound: "bustBoom",
        flash: "red",
        holdMs: 1400,
      });
      return;
    }

    if (state.phase !== prev.phase) {
      if (state.phase === "vote") {
        FX.showSplash({
          icon: "🗳",
          title: "VOTAÇÃO ABERTA!",
          subtitle: "Aprovam ou rejeitam este governo?",
          tone: "yellow",
          sound: "turn",
          holdMs: 950,
        });
      } else if (state.phase === "president_discard" || state.phase === "chancellor_enact") {
        FX.deal();
      } else if (state.phase === "power") {
        FX.drumroll();
      }
    }
  },

  _lawCardHtml(law, idx, actionLabel) {
    const isRef = law === "reformist";
    return `
      <button type="button" class="parl-law-card ${isRef ? "is-ref" : "is-auth"}" data-parl-law="${idx}">
        <span class="parl-law-icon">${isRef ? "🔵" : "🔴"}</span>
        <span class="parl-law-title">${isRef ? "REFORMISTA" : "AUTORITÁRIA"}</span>
        <span class="badge ${isRef ? "badge-cyan" : "badge-red"} mono" style="margin-top:8px;">${actionLabel}</span>
      </button>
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

    const deadSet = new Set(state.dead_ids || []);
    const isAlive = Boolean(state.my_role) && !deadSet.has(you.player_id) && !isScreen;
    const isPres = state.president_id === you.player_id && !isScreen;
    const isChanc = state.chancellor_id === you.player_id && !isScreen;
    const presName = playerMap[state.president_id]?.name || "---";
    const chancName = state.chancellor_id ? playerMap[state.chancellor_id]?.name || "---" : "---";

    // 1. Secret Identity Card (never on TV / Screen)
    let roleHtml = "";
    if (isScreen) {
      roleHtml = `
        <div class="screen-banner">
          <span class="badge badge-cyan mono">📺 MODO TELA • PARLAMENTO SECRETO</span>
          <span class="mono" style="font-size:0.82rem;font-weight:700;">Baralho: ${state.deck_count} leis</span>
        </div>
      `;
    } else if (state.my_role) {
      const isRef = state.my_role === "reformist";
      const isLeader = state.my_role === "leader";
      const roleTitle = isLeader ? "👑 LÍDER SECRETO" : isRef ? "🔵 REFORMISTA" : "🔴 INFILTRADO";
      const roleClass = isRef ? "text-cyan" : "text-pink";

      const allies = (state.known_infiltrators || [])
        .map((id) => playerMap[id]?.name)
        .filter(Boolean);
      const leaderName = state.known_leader ? playerMap[state.known_leader]?.name : null;

      let extraInfo = isRef
        ? "Aprove 5 Leis Reformistas ou casse o Líder Secreto."
        : isLeader
          ? allies.length
            ? `Infiltrado aliado: ${allies.join(", ")}`
            : "Os Infiltrados sabem quem você é. Finja ser Reformista!"
          : `Líder Secreto: ${leaderName || "?"}${allies.length ? ` • Aliados: ${allies.join(", ")}` : ""}`;

      roleHtml = `
        <div class="secret-card ${!window._parlHideSecret && !isRef ? "role-spy" : ""}" id="parl-toggle-secret" style="margin-bottom:14px;" title="Toque para ocultar ou mostrar">
          <div>
            <span class="eyebrow mono">SEU PAPEL SECRETO ${deadSet.has(you.player_id) ? "• CASSADO" : ""}</span>
            ${
              window._parlHideSecret
                ? `<div class="secret-masked">OCULTO</div>`
                : `<h3 class="${roleClass}" style="margin-top:2px;">${roleTitle}</h3>
                   <p class="text-muted" style="font-size:0.84rem;margin-top:3px;">${window.escapeHtml(extraInfo)}</p>`
            }
          </div>
          <span class="secret-tap-hint">${window._parlHideSecret ? "👁 MOSTRAR" : "🙈 OCULTAR"}</span>
        </div>
      `;
    }

    // 2. Law Tracks (Reformist 5 + Authoritarian 6 + Chaos 3)
    const refSlots = Array.from({ length: 5 }, (_, i) => {
      const filled = i < state.reformist_laws;
      return `<div class="parl-slot ref ${filled ? "filled" : ""}">${filled ? "🔵" : i + 1}</div>`;
    }).join("");

    const nPlayers = state.players.length;
    const authIcons = [
      nPlayers >= 9 ? "🔍" : "1",
      nPlayers >= 7 ? "🔍" : "2",
      nPlayers <= 6 ? "👁" : "⚡",
      "⚖️",
      "⚖️",
      "💀",
    ];
    const authSlots = Array.from({ length: 6 }, (_, i) => {
      const filled = i < state.authoritarian_laws;
      const dangerZone = i >= 2;
      return `<div class="parl-slot auth ${filled ? "filled" : ""} ${dangerZone ? "danger-zone" : ""}">${filled ? "🔴" : authIcons[i]}</div>`;
    }).join("");

    const chaosPips = Array.from({ length: 3 }, (_, i) =>
      `<span class="rej-pip ${i < state.election_tracker ? "filled" : ""}"></span>`
    ).join("");

    const boardHtml = `
      <div class="cyber-panel" style="margin-bottom:14px;">
        <div class="parl-track-row">
          <span class="eyebrow mono" style="margin:0;color:var(--cyan);">🔵 REFORMISTAS (${state.reformist_laws}/5)</span>
          <div class="parl-slots ref-slots">${refSlots}</div>
        </div>
        <div class="parl-track-row" style="margin-top:10px;">
          <span class="eyebrow mono" style="margin:0;color:var(--red);">🔴 AUTORITÁRIAS (${state.authoritarian_laws}/6)</span>
          <div class="parl-slots auth-slots">${authSlots}</div>
        </div>
        <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;margin-top:12px;flex-wrap:wrap;">
          <div style="display:flex;align-items:center;gap:8px;">
            <span class="mono" style="font-size:0.74rem;font-weight:800;">TRILHA DE CAOS:</span>
            <div class="rejection-pips">${chaosPips}</div>
          </div>
          <span class="badge mono">🃏 Baralho: ${state.deck_count}</span>
        </div>
        <div class="f7-event-banner mono" style="margin:12px 0 0;">
          <span>${window.escapeHtml(state.last_event || "")}</span>
        </div>
      </div>
    `;

    // 3. Phase Panel
    let phaseHtml = "";

    if (state.phase === "finished") {
      const refWon = state.winner === "reformist";
      const rolesList = state.players
        .map((p) => {
          const r = state.all_roles[p.id];
          const badge =
            r === "leader"
              ? '<span class="badge badge-pink">👑 LÍDER SECRETO</span>'
              : r === "infiltrator"
                ? '<span class="badge badge-red">🔴 INFILTRADO</span>'
                : '<span class="badge badge-cyan">🔵 REFORMISTA</span>';
          return `<div class="player-row"><span class="player-name">${window.escapeHtml(p.name)}</span>${badge}</div>`;
        })
        .join("");

      phaseHtml = `
        <div class="result-banner ${refWon ? "" : "defeat"}">
          <h2 class="${refWon ? "text-cyan" : "text-pink"}">
            ${refWon ? "🔵 VITÓRIA DOS REFORMISTAS!" : "🔴 VITÓRIA DOS INFILTRADOS!"}
          </h2>
          <p style="margin-top:6px;font-weight:700;">${window.escapeHtml(state.win_reason)}</p>
          ${
            you.is_host
              ? `<button id="parl-back-lobby" class="btn btn-primary" style="margin-top:14px;">VOLTAR AO LOBBY ▸</button>`
              : ""
          }
        </div>
        <div class="cyber-panel">
          <span class="eyebrow mono">REVELAÇÃO DOS PAPÉIS</span>
          <div class="player-list">${rolesList}</div>
        </div>
      `;
    } else if (state.phase === "nominate") {
      const eligible = new Set(state.eligible_chancellor_ids || []);
      const canNom = isPres || you.is_host;
      const cards = state.players
        .map((p) => {
          const isDead = deadSet.has(p.id);
          const isElig = eligible.has(p.id);
          const isP = p.id === state.president_id;
          return `
            <div class="agent-card ${canNom && isElig ? "selectable" : ""} ${isP ? "is-leader" : ""}" style="${isDead ? "opacity:0.4;text-decoration:line-through;" : !isElig && !isP ? "opacity:0.55;" : ""}" ${canNom && isElig ? `data-parl-nom="${p.id}"` : ""}>
              <div class="player-name">${window.escapeHtml(p.name)}</div>
              <div style="margin-top:6px;">
                ${isP ? '<span class="badge badge-yellow">🏛 PRESIDENTE</span>' : ""}
                ${isDead ? '<span class="badge badge-red">CASSADO</span>' : ""}
                ${!isDead && !isP && isElig && canNom ? '<span class="badge badge-cyan">INDICAR ▸</span>' : ""}
              </div>
            </div>
          `;
        })
        .join("");

      phaseHtml = `
        <div class="cyber-panel">
          <span class="eyebrow mono">FASE 1 • INDICAÇÃO DE GOVERNO</span>
          <h3>🏛 PRESIDENTE: ${window.escapeHtml(presName)}</h3>
          <p class="text-muted" style="margin-top:4px;">${
            isPres ? "Escolha quem você indica para Chanceler:" : `Aguardando ${window.escapeHtml(presName)} indicar um Chanceler.`
          }</p>
          <div class="agents-grid">${cards}</div>
        </div>
      `;
    } else if (state.phase === "vote") {
      const aliveCount = state.players.length - deadSet.size;
      phaseHtml = `
        <div class="cyber-panel" style="text-align:center;">
          <span class="eyebrow mono">FASE 2 • VOTAÇÃO (${state.votes_count}/${aliveCount})</span>
          <h3>🏛 ${window.escapeHtml(presName)} + 🎖 ${window.escapeHtml(chancName)}</h3>
          ${
            state.authoritarian_laws >= 3
              ? `<p class="text-red mono" style="font-size:0.8rem;font-weight:800;margin-top:6px;">⚠ ATENÇÃO: Se o Líder Secreto for eleito Chanceler agora, os Infiltrados vencem!</p>`
              : ""
          }
          ${
            isAlive
              ? state.my_vote
                ? `<div class="badge badge-yellow" style="margin-top:14px;font-size:0.9rem;">✔ VOTO REGISTRADO (${state.my_vote === "yes" ? "SIM" : "NÃO"}) • Aguardando os demais...</div>`
                : `
                  <div class="vote-buttons-row">
                    <button id="parl-vote-yes" class="btn btn-green btn-lg">✔ SIM (APROVAR)</button>
                    <button id="parl-vote-no" class="btn btn-danger btn-lg">✕ NÃO (REJEITAR)</button>
                  </div>
                `
              : `<p class="text-muted mono" style="margin-top:12px;">Aguardando os parlamentares votarem...</p>`
          }
        </div>
      `;
    } else if (state.phase === "president_discard") {
      phaseHtml = `
        <div class="cyber-panel" style="text-align:center;">
          <span class="eyebrow mono">FASE 3 • SESSÃO LEGISLATIVA</span>
          ${
            isPres
              ? `
                <h3>DESCARTAR 1 LEI EM SEGREDO</h3>
                <p class="text-muted" style="margin:4px 0 14px;">Toque na carta que você quer <strong>DESCARTAR</strong>. As outras 2 vão para ${window.escapeHtml(chancName)}.</p>
                <div class="parl-hand-grid">
                  ${(state.hand || []).map((law, i) => this._lawCardHtml(law, i, "DESCARTAR")).join("")}
                </div>
              `
              : `
                <h3>🏛 ${window.escapeHtml(presName)} ESTÁ ANALISANDO 3 LEIS...</h3>
                <p class="text-muted" style="margin-top:6px;">O Presidente descartará 1 carta em segredo e passará 2 para ${window.escapeHtml(chancName)}.</p>
              `
          }
        </div>
      `;
    } else if (state.phase === "chancellor_enact") {
      phaseHtml = `
        <div class="cyber-panel" style="text-align:center;">
          <span class="eyebrow mono">FASE 3 • PROMULGAÇÃO</span>
          ${
            state.veto_proposed
              ? isPres
                ? `
                  <h3>⚠ ${window.escapeHtml(chancName)} PROPÔS VETO!</h3>
                  <p class="text-muted" style="margin:6px 0 14px;">Aceitar descarta ambas as leis e avança a Trilha de Caos em +1.</p>
                  <div class="vote-buttons-row">
                    <button id="parl-veto-yes" class="btn btn-green btn-lg">✔ ACEITAR VETO</button>
                    <button id="parl-veto-no" class="btn btn-danger btn-lg">✕ RECUSAR VETO</button>
                  </div>
                `
                : `<h3>⚠ VETO PROPOSTO!</h3><p class="text-muted" style="margin-top:6px;">Aguardando resposta do Presidente ${window.escapeHtml(presName)}...</p>`
              : isChanc
                ? `
                  <h3>ESCOLHA 1 LEI PARA APROVAR</h3>
                  <p class="text-muted" style="margin:4px 0 14px;">Toque na carta que você quer <strong>PROMULGAR</strong> no Parlamento.</p>
                  <div class="parl-hand-grid">
                    ${(state.hand || []).map((law, i) => this._lawCardHtml(law, i, "APROVAR")).join("")}
                  </div>
                  ${
                    state.veto_unlocked
                      ? `<button id="parl-propose-veto" class="btn btn-yellow" style="margin-top:14px;">✋ PROPOR VETO</button>`
                      : ""
                  }
                `
                : `
                  <h3>🎖 ${window.escapeHtml(chancName)} ESTÁ ESCOLHENDO A LEI...</h3>
                  <p class="text-muted" style="margin-top:6px;">O Chanceler recebeu 2 cartas de ${window.escapeHtml(presName)} e vai promulgar 1 delas.</p>
                `
          }
        </div>
      `;
    } else if (state.phase === "power") {
      const pwr = state.active_power;
      if (pwr === "peek_deck") {
        phaseHtml = `
          <div class="cyber-panel" style="text-align:center;">
            <span class="eyebrow mono">PODER PRESIDENCIAL • 👁 ESPIAR BARALHO</span>
            ${
              isPres
                ? `
                  <h3>PRÓXIMAS 3 LEIS DO BARALHO</h3>
                  <div class="parl-hand-grid" style="margin:14px 0;">
                    ${(state.peek_cards || [])
                      .map((law, i) => `<div class="parl-law-card ${law === "reformist" ? "is-ref" : "is-auth"}" style="cursor:default;"><span class="mono" style="font-size:0.75rem;">#${i + 1}</span><span class="parl-law-icon">${law === "reformist" ? "🔵" : "🔴"}</span><span class="parl-law-title">${law === "reformist" ? "REFORMISTA" : "AUTORITÁRIA"}</span></div>`)
                      .join("")}
                  </div>
                  <button id="parl-power-done" class="btn btn-primary btn-lg">✔ ENTENDI, CONTINUAR ▸</button>
                `
                : `<h3>👁 ${window.escapeHtml(presName)} ESTÁ ESPIANDO AS PRÓXIMAS 3 LEIS...</h3>`
            }
          </div>
        `;
      } else if (pwr === "investigate_done" && state.power_result) {
        const isRef = state.power_result.party === "reformist";
        phaseHtml = `
          <div class="cyber-panel" style="text-align:center;">
            <span class="eyebrow mono">RESULTADO SECRETO DA INVESTIGAÇÃO</span>
            <h3>${window.escapeHtml(state.power_result.target_name)} É DO PARTIDO:</h3>
            <div class="badge ${isRef ? "badge-cyan" : "badge-red"}" style="font-size:1.1rem;padding:8px 18px;margin:14px 0;">
              ${isRef ? "🔵 REFORMISTA" : "🔴 INFILTRADO"}
            </div>
            <div><button id="parl-power-done" class="btn btn-primary btn-lg">✔ CONTINUAR ▸</button></div>
          </div>
        `;
      } else {
        const titles = {
          investigate: "🔍 INVESTIGAR PARTIDO DE UM JOGADOR",
          special_election: "⚡ ESCOLHER O PRÓXIMO PRESIDENTE",
          execute: "⚖️ CASSAR MANDATO (ELIMINAR JOGADOR)",
        };
        const invSet = new Set(state.investigated_ids || []);
        const targets = state.players
          .filter((p) => !deadSet.has(p.id) && p.id !== state.president_id && (pwr !== "investigate" || !invSet.has(p.id)))
          .map(
            (p) => `
              <div class="agent-card ${isPres || you.is_host ? "selectable" : ""}" ${isPres || you.is_host ? `data-parl-power-target="${p.id}"` : ""}>
                <div class="player-name">${window.escapeHtml(p.name)}</div>
              </div>
            `
          )
          .join("");

        phaseHtml = `
          <div class="cyber-panel accent-pink" style="text-align:center;">
            <span class="eyebrow mono">PODER PRESIDENCIAL</span>
            <h3>${titles[pwr] || "PODER PRESIDENCIAL"}</h3>
            <p class="text-muted" style="margin-top:4px;">${
              isPres ? "Toque no jogador escolhido:" : `Aguardando o Presidente ${window.escapeHtml(presName)} escolher...`
            }</p>
            <div class="agents-grid">${targets}</div>
          </div>
        `;
      }
    }

    container.innerHTML = `
      <div class="${isScreen ? "screen-stage" : ""}">
        ${roleHtml}
        ${boardHtml}
        ${phaseHtml}
      </div>
    `;

    // Bind events
    container.querySelector("#parl-toggle-secret")?.addEventListener("click", () => {
      window._parlHideSecret = !window._parlHideSecret;
      this.render(container, data, send);
    });

    container.querySelectorAll("[data-parl-nom]").forEach((el) => {
      el.addEventListener("click", () => {
        send({ type: "game_action", action: "nominate_chancellor", payload: { target_id: el.dataset.parlNom } });
      });
    });

    container.querySelector("#parl-vote-yes")?.addEventListener("click", () => {
      send({ type: "game_action", action: "cast_vote", payload: { vote: "yes" } });
    });
    container.querySelector("#parl-vote-no")?.addEventListener("click", () => {
      send({ type: "game_action", action: "cast_vote", payload: { vote: "no" } });
    });

    container.querySelectorAll("[data-parl-law]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const act = state.phase === "president_discard" ? "president_discard" : "chancellor_enact";
        send({ type: "game_action", action: act, payload: { index: Number(btn.dataset.parlLaw) } });
      });
    });

    container.querySelector("#parl-propose-veto")?.addEventListener("click", () => {
      send({ type: "game_action", action: "propose_veto", payload: {} });
    });
    container.querySelector("#parl-veto-yes")?.addEventListener("click", () => {
      send({ type: "game_action", action: "respond_veto", payload: { accept: true } });
    });
    container.querySelector("#parl-veto-no")?.addEventListener("click", () => {
      send({ type: "game_action", action: "respond_veto", payload: { accept: false } });
    });

    container.querySelector("#parl-power-done")?.addEventListener("click", () => {
      send({ type: "game_action", action: "use_power", payload: {} });
    });
    container.querySelectorAll("[data-parl-power-target]").forEach((el) => {
      el.addEventListener("click", () => {
        send({ type: "game_action", action: "use_power", payload: { target_id: el.dataset.parlPowerTarget } });
      });
    });
    container.querySelector("#parl-back-lobby")?.addEventListener("click", () => {
      send({ type: "end_match" });
    });

    this._triggerFeedback(state, you);
  },
};
