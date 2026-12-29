window._resHideSecret = false;
window._resFxPrev = null;

window.ResistanceGameView = {
  _triggerFeedback(state, you, container) {
    const FX = window.MangueFX;
    if (!FX) return;
    const histLen = (state.mission_history || []).length;
    const teamKey = (state.proposed_team || []).join(",");
    const prev = window._resFxPrev;
    window._resFxPrev = {
      phase: state.phase,
      histLen,
      teamKey,
      winner: state.winner,
    };
    if (!prev) return;

    if (state.phase === "finished" && prev.phase !== "finished") {
      const resWon = state.winner === "resistance";
      const iWon = you.is_screen || !state.my_role || state.winner === state.my_role;
      FX.showCardReveal({
        eyebrow: "FIM DE JOGO",
        value: resWon ? "🛡" : "☠",
        subtitle: resWon ? "A RESISTÊNCIA VENCEU!" : "OS ESPIÕES VENCERAM!",
        tone: resWon ? "cyan" : "pink",
        onFlipSound: iWon ? "victory" : "defeat",
        confetti: iWon,
        flash: resWon ? "cyan" : "red",
        suspenseMs: 420,
        holdMs: 1700,
      });
      return;
    }
    if (histLen > prev.histLen) {
      const latest = state.mission_history[histLen - 1];
      const ok = latest?.outcome === "resistance";
      FX.showCardReveal({
        eyebrow: `MISSÃO #${histLen}`,
        value: ok ? "🛡" : "☠",
        subtitle: ok
          ? "MISSÃO CONCLUÍDA!"
          : `SABOTADA! (${latest?.fails ?? 1} FALHA${(latest?.fails ?? 1) > 1 ? "S" : ""})`,
        tone: ok ? "cyan" : "red",
        onFlipSound: ok ? "revealOk" : "bustBoom",
        flash: ok ? "cyan" : "red",
        suspenseMs: 420,
        holdMs: 1350,
      });
      return;
    }
    if (state.phase !== prev.phase) {
      if (state.phase === "team_vote") {
        FX.showSplash({
          icon: "🗳",
          title: "HORA DE VOTAR!",
          subtitle: "Aprove ou rejeite a equipe proposta.",
          tone: "yellow",
          sound: "turn",
          holdMs: 950,
        });
      } else if (state.phase === "mission_vote") {
        FX.showSplash({
          icon: "🎯",
          title: "MISSÃO EM CURSO",
          subtitle: "Agentes escolhidos votam em segredo!",
          tone: "pink",
          sound: "drumroll",
          holdMs: 1050,
        });
      } else {
        FX.vote();
      }
      return;
    }
    if (teamKey !== prev.teamKey) {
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

    const isLeader = state.leader_id === you.player_id;
    const canLeadAction = isLeader || you.is_host;
    const leaderName = playerMap[state.leader_id]?.name || "---";
    const isSpy = state.my_role === "spy";
    const isScreenMode = Boolean(you.is_screen);
    const isParticipant = Boolean(state.my_role) && !isScreenMode;

    // 1. Tap-to-hide Secret Identity Card (never shown in Screen Mode)
    let identityHtml = "";
    if (isScreenMode) {
      identityHtml = `
        <div class="screen-banner">
          <span class="badge badge-cyan mono">📺 MODO TELA</span>
          <span class="mono text-muted" style="font-size:0.8rem;">${state.players.length} agentes • ${state.num_spies} espiões infiltrados</span>
        </div>
      `;
    } else if (isParticipant) {
      const fellowSpies = (state.known_spies || [])
        .filter((pid) => pid !== you.player_id)
        .map((pid) => playerMap[pid]?.name)
        .filter(Boolean);

      identityHtml = `
        <div class="secret-card ${!window._resHideSecret && isSpy ? "role-spy" : ""}" id="res-toggle-secret" style="margin-bottom:14px;" title="Toque para ocultar ou mostrar">
          <div>
            <span class="eyebrow mono">SEU PAPEL</span>
            ${
              window._resHideSecret
                ? `<div class="secret-masked">OCULTO</div>`
                : `
                  <h3 class="${isSpy ? "text-pink" : "text-cyan"}" style="margin-top:2px;">
                    ${isSpy ? "☠ ESPIÃO" : "🛡 RESISTÊNCIA"}
                  </h3>
                  ${
                    isSpy
                      ? `<p class="mono text-pink" style="font-size:0.8rem;margin-top:4px;">
                          Aliados: ${fellowSpies.length ? window.escapeHtml(fellowSpies.join(", ")) : "Só você"}
                        </p>`
                      : `<p class="text-muted" style="font-size:0.85rem;margin-top:2px;">${state.num_spies} espiões infiltrados</p>`
                  }
                `
            }
          </div>
          <span class="secret-tap-hint">${window._resHideSecret ? "👁 MOSTRAR" : "🙈 OCULTAR"}</span>
        </div>
      `;
    }

    // 2. Mission scoreboard
    const missionsHtml = state.mission_sizes
      .map((size, idx) => {
        const hist = state.mission_history[idx];
        const isCurrent = idx === state.current_mission && state.phase !== "finished";
        const twoFails = state.two_fails_mission_index === idx;
        let cls = "";
        let label = `${size} ag.`;
        if (hist) {
          cls = hist.outcome === "resistance" ? "won-resistance" : "won-spy";
          label = hist.outcome === "resistance" ? "RES." : "ESP.";
        } else if (isCurrent) {
          cls = "current";
        }
        return `
          <div class="mission-node ${cls}">
            <div class="mono text-muted" style="font-size:0.68rem;">M${idx + 1}</div>
            <div class="mission-size">${size}${twoFails ? "*" : ""}</div>
            <div class="mono" style="font-size:0.65rem;">${label}</div>
          </div>
        `;
      })
      .join("");

    // 3. Rejection Track
    const rejPips = Array.from({ length: 5 }, (_, i) =>
      `<span class="rej-pip ${i < state.rejection_count ? "filled" : ""}"></span>`
    ).join("");

    // 4. Phase Panel
    let phaseHtml = "";

    if (state.phase === "team_select") {
      const selectedSet = new Set(state.proposed_team);
      const cardsHtml = state.players
        .map((p) => {
          const isSel = selectedSet.has(p.id);
          const isLdr = p.id === state.leader_id;
          return `
            <div class="agent-card ${canLeadAction ? "selectable" : ""} ${isSel ? "selected" : ""} ${isLdr ? "is-leader" : ""}" data-toggle-agent="${p.id}">
              <div class="player-name">${window.escapeHtml(p.name)}</div>
              <div style="margin-top:6px;">
                ${isLdr ? '<span class="badge badge-cyan">LÍDER</span>' : ""}
                ${isSel ? '<span class="badge badge-yellow">NA MISSÃO</span>' : ""}
              </div>
            </div>
          `;
        })
        .join("");

      const readyCount = state.proposed_team.length;
      const needed = state.current_mission_size;

      phaseHtml = `
        <div class="cyber-panel accent-pink">
          <span class="eyebrow mono">MISSÃO ${state.current_mission + 1} • LÍDER: ${window.escapeHtml(leaderName)}</span>
          <h3>ESCOLHER ${needed} AGENTES (${readyCount}/${needed})</h3>
          <div class="agents-grid">${cardsHtml}</div>
          ${
            canLeadAction
              ? `<button id="res-submit-team" class="btn btn-pink btn-lg btn-block" ${readyCount === needed ? "" : "disabled"}>
                  PROPOR EQUIPE ▸
                </button>`
              : ""
          }
        </div>
      `;
    } else if (state.phase === "team_vote") {
      const votedSet = new Set(state.team_voted_ids || []);
      const teamNames = state.proposed_team.map((pid) => playerMap[pid]?.name || "?").join(", ");
      const voteRoster = state.players
        .map((p) => {
          const voted = votedSet.has(p.id);
          return `
            <div class="agent-card ${state.proposed_team.includes(p.id) ? "selected" : ""}">
              <div class="player-name">${window.escapeHtml(p.name)}</div>
              <div style="margin-top:5px;">
                ${voted ? '<span class="badge badge-green">✓ VOTOU</span>' : '<span class="badge badge-yellow">...</span>'}
              </div>
            </div>
          `;
        })
        .join("");

      phaseHtml = `
        <div class="cyber-panel accent-pink">
          <span class="eyebrow mono">VOTAÇÃO DA EQUIPE • MISSÃO ${state.current_mission + 1}</span>
          <h3 class="text-yellow">${window.escapeHtml(teamNames)}</h3>

          ${
            isParticipant
              ? `
                <div class="vote-buttons-row">
                  <button id="res-vote-approve" class="btn ${state.my_team_vote === "approve" ? "btn-green" : "btn-ghost"} btn-lg">
                    ✔ APROVAR
                  </button>
                  <button id="res-vote-reject" class="btn ${state.my_team_vote === "reject" ? "btn-pink" : "btn-ghost"} btn-lg">
                    ✕ REJEITAR
                  </button>
                </div>
              `
              : ""
          }

          <div class="agents-grid" style="margin-top:14px;">${voteRoster}</div>
        </div>
      `;
    } else if (state.phase === "team_vote_result") {
      const res = state.last_team_vote;
      const breakdownHtml = state.players
        .map((p) => {
          const v = res.votes[p.id];
          return `
            <div class="agent-card">
              <div class="player-name">${window.escapeHtml(p.name)}</div>
              <div style="margin-top:5px;">
                ${v === "approve" ? '<span class="badge badge-green">APROVOU</span>' : '<span class="badge badge-red">REJEITOU</span>'}
              </div>
            </div>
          `;
        })
        .join("");

      phaseHtml = `
        <div class="cyber-panel accent-pink">
          <h3 class="${res.approved ? "text-green" : "text-red"}">
            ${res.approved ? "✔ EQUIPE APROVADA" : "✕ EQUIPE REJEITADA"} (${res.approvals} × ${res.rejections})
          </h3>
          <div class="agents-grid">${breakdownHtml}</div>
          ${
            canLeadAction
              ? `<button id="res-continue-vote" class="btn btn-primary btn-lg btn-block">
                  ${res.approved ? "EXECUTAR MISSÃO ▸" : "PRÓXIMO LÍDER ▸"}
                </button>`
              : `<p class="text-muted mono" style="text-align:center;font-size:0.8rem;">Aguardando Líder ou Mestre...</p>`
          }
        </div>
      `;
    } else if (state.phase === "mission_vote") {
      const inTeam = state.proposed_team.includes(you.player_id);
      const votedSet = new Set(state.mission_voted_ids || []);
      const teamCards = state.proposed_team
        .map((pid) => {
          const p = playerMap[pid];
          const voted = votedSet.has(pid);
          return `
            <div class="agent-card selected">
              <div class="player-name">${window.escapeHtml(p?.name || "?")}</div>
              <div style="margin-top:5px;">
                ${voted ? '<span class="badge badge-green">✓ PRONTO</span>' : '<span class="badge badge-yellow">...</span>'}
              </div>
            </div>
          `;
        })
        .join("");

      phaseHtml = `
        <div class="cyber-panel accent-pink">
          <span class="eyebrow mono">MISSÃO ${state.current_mission + 1} (${state.required_fails} falha${state.required_fails > 1 ? "s" : ""} p/ sabotar)</span>
          <div class="agents-grid">${teamCards}</div>
          ${
            inTeam
              ? `
                <div class="vote-buttons-row">
                  <button id="res-mission-success" class="btn ${state.my_mission_vote === "success" ? "btn-green" : "btn-primary"} btn-lg">
                    🛡 SUCESSO
                  </button>
                  <button id="res-mission-fail" class="btn ${state.my_mission_vote === "fail" ? "btn-pink" : "btn-danger"} btn-lg" ${isSpy ? "" : "disabled"}>
                    ☠ SABOTAR
                  </button>
                </div>
              `
              : `<p class="text-muted mono" style="text-align:center;font-size:0.82rem;">Aguardando equipe em missão...</p>`
          }
        </div>
      `;
    } else if (state.phase === "mission_result") {
      const last = state.mission_history[state.mission_history.length - 1];
      const resWon = last.outcome === "resistance";
      phaseHtml = `
        <div class="cyber-panel accent-pink" style="text-align:center;">
          <h3 class="${resWon ? "text-cyan" : "text-pink"}">
            ${resWon ? "🛡 MISSÃO BEM-SUCEDIDA!" : "☠ MISSÃO SABOTADA!"}
          </h3>
          <p class="mono" style="margin:10px 0 16px;">
            <span class="text-green">✔ ${last.successes}</span> &nbsp;|&nbsp; <span class="text-red">☠ ${last.fails}</span>
          </p>
          ${
            canLeadAction
              ? `<button id="res-next-mission" class="btn btn-primary btn-lg">PRÓXIMA MISSÃO ▸</button>`
              : `<p class="text-muted mono" style="font-size:0.8rem;">Aguardando Líder ou Mestre...</p>`
          }
        </div>
      `;
    } else if (state.phase === "finished") {
      const resWon = state.winner === "resistance";
      const allRolesHtml = state.players
        .map((p) => {
          const role = state.all_roles?.[p.id];
          return `
            <div class="agent-card" style="border-color:${role === "spy" ? "var(--pink)" : "var(--cyan)"};">
              <div class="player-name">${window.escapeHtml(p.name)}</div>
              <div style="margin-top:5px;">
                ${role === "spy" ? '<span class="badge badge-pink">☠ ESPIÃO</span>' : '<span class="badge badge-cyan">🛡 RESISTÊNCIA</span>'}
              </div>
            </div>
          `;
        })
        .join("");

      phaseHtml = `
        <div class="result-banner ${resWon ? "" : "defeat"}">
          <h3 class="${resWon ? "text-cyan" : "text-pink"}">
            ${resWon ? "🛡 VITÓRIA DA RESISTÊNCIA!" : "☠ VITÓRIA DOS ESPIÕES!"}
          </h3>
          <p style="margin-top:4px;">${window.escapeHtml(state.win_reason || "")}</p>
          <div class="agents-grid" style="margin-top:14px;">${allRolesHtml}</div>
          ${
            you.is_host
              ? `<button id="res-back-lobby" class="btn btn-primary" style="margin-top:12px;">VOLTAR AO LOBBY ▸</button>`
              : ""
          }
        </div>
      `;
    }

    // 5. History Log
    const historyHtml = state.mission_history.length
      ? `
        <div class="cyber-panel" style="margin-top:14px;">
          <span class="eyebrow mono">HISTÓRICO</span>
          <div class="history-list">
            ${state.mission_history
              .map((h) => {
                const names = h.team.map((pid) => playerMap[pid]?.name || "?").join(", ");
                return `
                  <div class="history-item ${h.outcome}">
                    <div><strong>M${h.mission_number}</strong> — <span class="text-muted">${window.escapeHtml(names)}</span></div>
                    <div class="mono"><span class="text-green">✔${h.successes}</span> <span class="text-red">☠${h.fails}</span></div>
                  </div>
                `;
              })
              .join("")}
          </div>
        </div>
      `
      : "";

    container.innerHTML = `
      <div class="${isScreenMode ? "screen-stage" : ""}">
        ${identityHtml}
        <div class="missions-track">${missionsHtml}</div>
        <div class="rejection-bar">
          <div class="mono" style="font-size:0.82rem;">
            <span class="text-cyan">RES ${state.scores.resistance}</span> × <span class="text-pink">${state.scores.spy} ESP</span>
          </div>
          <div style="display:flex;align-items:center;gap:8px;">
            <span class="mono text-muted" style="font-size:0.74rem;">REJEIÇÕES</span>
            <div class="rejection-pips">${rejPips}</div>
          </div>
        </div>
        ${phaseHtml}
        ${historyHtml}
      </div>
    `;

    // Bind events
    container.querySelector("#res-toggle-secret")?.addEventListener("click", () => {
      window._resHideSecret = !window._resHideSecret;
      this.render(container, data, send);
    });

    if (state.phase === "team_select" && canLeadAction) {
      container.querySelectorAll("[data-toggle-agent]").forEach((el) => {
        el.addEventListener("click", () => {
          send({
            type: "game_action",
            action: "toggle_team_member",
            payload: { target_player_id: el.dataset.toggleAgent },
          });
        });
      });
      container.querySelector("#res-submit-team")?.addEventListener("click", () => {
        send({ type: "game_action", action: "submit_team", payload: {} });
      });
    }

    container.querySelector("#res-vote-approve")?.addEventListener("click", () => {
      send({ type: "game_action", action: "cast_team_vote", payload: { vote: "approve" } });
    });
    container.querySelector("#res-vote-reject")?.addEventListener("click", () => {
      send({ type: "game_action", action: "cast_team_vote", payload: { vote: "reject" } });
    });
    container.querySelector("#res-continue-vote")?.addEventListener("click", () => {
      send({ type: "game_action", action: "continue_after_team_vote", payload: {} });
    });
    container.querySelector("#res-mission-success")?.addEventListener("click", () => {
      send({ type: "game_action", action: "cast_mission_vote", payload: { vote: "success" } });
    });
    container.querySelector("#res-mission-fail")?.addEventListener("click", () => {
      send({ type: "game_action", action: "cast_mission_vote", payload: { vote: "fail" } });
    });
    container.querySelector("#res-next-mission")?.addEventListener("click", () => {
      send({ type: "game_action", action: "next_mission", payload: {} });
    });
    container.querySelector("#res-back-lobby")?.addEventListener("click", () => {
      send({ type: "end_match" });
    });

    this._triggerFeedback(state, you, container);
  },
};
