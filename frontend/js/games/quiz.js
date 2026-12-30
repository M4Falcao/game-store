window._quizTimer = null;
window._quizFxPrev = null;
window._quizLastTap = 0;

window.QuizGameView = {
  SHAPES: ["▲", "◆", "●", "■"],
  DRAFT_KEY: "mangue_quiz_draft",

  // Rascunho do Mestre: sobrevive a recarregar a página ou trocar de app no celular.
  _loadDraft() {
    try {
      const d = JSON.parse(sessionStorage.getItem(this.DRAFT_KEY));
      if (d && Array.isArray(d.options)) return d;
    } catch (_) {}
    return { question: "", options: ["", "", "", ""], correct: null };
  },

  _saveDraft(draft) {
    try {
      if (draft) sessionStorage.setItem(this.DRAFT_KEY, JSON.stringify(draft));
      else sessionStorage.removeItem(this.DRAFT_KEY);
    } catch (_) {}
  },

  _rankingHtml(state, hostId) {
    // O Mestre só escreve; não polui o placar enquanto não tiver pontuado.
    const rows = state.ranking.filter((r) => r.score > 0 || (r.id !== hostId && r.id !== state.author_id));
    const medals = ["🥇", "🥈", "🥉"];
    return `
      <div class="cyber-panel quiz-ranking">
        <span class="eyebrow mono">PLACAR</span>
        <ol>
          ${rows
            .map((r) => {
              // Empates dividem a mesma posição
              const pos = rows.findIndex((o) => o.score === r.score);
              return `
                <li class="${pos === 0 && r.score > 0 ? "is-first" : ""}">
                  <span class="mono">${(r.score > 0 && medals[pos]) || `${pos + 1}º`}</span>
                  <strong>${window.escapeHtml(r.name)}</strong>
                  ${r.gained ? `<span class="quiz-gained mono">+${r.gained}</span>` : ""}
                  <span class="mono quiz-score">${r.score}</span>
                </li>`;
            })
            .join("")}
        </ol>
      </div>`;
  },

  _formHtml(state) {
    const draft = this._loadDraft();
    return `
      <form id="quiz-form" class="cyber-panel quiz-form" autocomplete="off">
        <label class="eyebrow mono" for="quiz-question">PERGUNTA #${state.question_number}</label>
        <textarea id="quiz-question" class="cyber-input" rows="2" maxlength="200" placeholder="Escreva a pergunta..." required>${window.escapeHtml(draft.question)}</textarea>
        <span class="eyebrow mono">4 OPÇÕES • MARQUE A CERTA ✓</span>
        ${this.SHAPES.map(
          (shape, i) => `
            <div class="quiz-form-row quiz-c${i}">
              <span class="quiz-shape" aria-hidden="true">${shape}</span>
              <input type="text" class="cyber-input" data-quiz-opt="${i}" maxlength="80" placeholder="Opção ${i + 1}" aria-label="Opção ${i + 1}" value="${window.escapeHtml(draft.options[i])}" required />
              <label class="quiz-correct" title="Esta é a certa">
                <input type="radio" name="quiz-correct" value="${i}" aria-label="Opção ${i + 1} é a certa" ${draft.correct === i ? "checked" : ""} required />
                <span aria-hidden="true">✓</span>
              </label>
            </div>`
        ).join("")}
        <button type="submit" class="btn btn-primary btn-lg btn-block">LANÇAR PERGUNTA ▸</button>
      </form>`;
  },

  _tilesHtml(state, canAnswer) {
    const revealed = state.phase === "reveal";
    return `
      <div class="quiz-grid">
        ${state.options
          .map((opt, i) => {
            const mine = state.my_choice === i;
            const correct = state.correct_index === i;
            const dim = revealed ? !correct : state.my_choice !== null && !mine;
            const tags = [];
            if (mine) tags.push("SUA RESPOSTA");
            if (correct) tags.push("✓ CERTA");
            if (revealed) tags.push(`👥 ${state.option_counts[i]}`);
            return `
              <button type="button" class="quiz-tile quiz-c${i} ${dim ? "is-dim" : ""} ${mine ? "is-mine" : ""} ${revealed && correct ? "is-correct" : ""}" data-quiz-choice="${i}" ${canAnswer ? "" : "disabled"}>
                <span class="quiz-shape" aria-hidden="true">${this.SHAPES[i]}</span>
                <span class="quiz-tile-text">${window.escapeHtml(opt)}</span>
                ${tags.length ? `<span class="quiz-tile-tag mono">${tags.join(" • ")}</span>` : ""}
              </button>`;
          })
          .join("")}
      </div>`;
  },

  _statusHtml(state, isScreen) {
    if (state.phase === "reveal") {
      if (isScreen || state.is_author || !state.is_participant) return "";
      if (state.my_choice === null) return `<div class="quiz-status is-wrong">⏱ Você não respondeu</div>`;
      return state.my_points
        ? `<div class="quiz-status is-right">🎉 Acertou! +${state.my_points} pts</div>`
        : `<div class="quiz-status is-wrong">Não foi dessa vez!</div>`;
    }
    if (state.my_choice !== null) return `<div class="quiz-status">Resposta enviada! Aguardando os outros...</div>`;
    return "";
  },

  _questionHtml(state, canAnswer, isScreen, isHost) {
    const open = state.phase === "question";
    const hostControls = !isHost
      ? ""
      : open
        ? `<button id="quiz-reveal" class="btn btn-ghost btn-block">REVELAR AGORA</button>`
        : `<div class="quiz-host-actions">
             <button id="quiz-finish" class="btn btn-ghost">🏆 PÓDIO FINAL</button>
             <button id="quiz-next" class="btn btn-primary">PRÓXIMA PERGUNTA ▸</button>
           </div>`;
    return `
      <div class="cyber-panel quiz-question">
        <div class="quiz-question-top mono">
          <span>PERGUNTA #${state.question_number}</span>
          ${open ? `<span>👥 <span id="quiz-count"></span></span><span id="quiz-clock" class="quiz-clock"></span>` : ""}
        </div>
        ${open ? `<div class="quiz-bar"><div id="quiz-bar-fill"></div></div>` : ""}
        <h2>${window.escapeHtml(state.question)}</h2>
      </div>
      ${this._statusHtml(state, isScreen)}
      ${this._tilesHtml(state, canAnswer)}
      ${hostControls}`;
  },

  _startTimer(container, state, isHost, send) {
    clearInterval(window._quizTimer);
    window._quizTimer = null;
    if (state.phase !== "question") return;

    const clock = container.querySelector("#quiz-clock");
    const fill = container.querySelector("#quiz-bar-fill");
    const endAt = performance.now() + state.remaining_ms;
    let lastSec = null;
    // O Mestre avisa o fim do tempo; os demais só cobrem se ele tiver caído.
    let notifyAt = endAt + (isHost ? 100 : 1500);

    const tick = () => {
      if (!clock.isConnected || !container.closest(".view")?.classList.contains("active")) {
        clearInterval(window._quizTimer);
        return;
      }
      const now = performance.now();
      const left = Math.max(0, endAt - now);
      const sec = Math.ceil(left / 1000);
      fill.style.width = `${(left / (state.duration_sec * 1000)) * 100}%`;
      if (sec !== lastSec) {
        clock.textContent = `⏱ ${sec}`;
        clock.classList.toggle("urgent", sec <= 5);
        if (lastSec !== null && sec > 0 && sec <= 5) window.MangueFX?.tick();
        lastSec = sec;
      }
      if (now >= notifyAt) {
        notifyAt = now + 3000;
        send({ type: "game_action", action: "time_up", payload: { question_number: state.question_number } });
      }
    };
    tick();
    window._quizTimer = setInterval(tick, 100);
  },

  _feedback(state, matchId, isScreen) {
    const FX = window.MangueFX;
    const prev = window._quizFxPrev;
    window._quizFxPrev = { matchId, phase: state.phase };
    if (!FX || !prev || prev.matchId !== matchId || prev.phase === state.phase) return;
    if (state.phase === "question") {
      FX.turn();
    } else if (state.phase === "reveal") {
      if (state.my_points) {
        FX.revealOk();
        FX.confetti(24);
      } else if (isScreen || state.is_author) {
        FX.revealOk();
      } else {
        FX.revealErr();
      }
    } else if (state.phase === "finished") {
      FX.victory();
      FX.confetti(56);
    }
  },

  render(container, data, send) {
    const { room, match, you } = data;
    const state = match.state;
    const isScreen = Boolean(you.is_screen);
    const canAnswer =
      state.phase === "question" && state.is_participant && !isScreen && !state.is_author && state.my_choice === null;
    const act = (action, payload = {}) => send({ type: "game_action", action, payload });

    // O rascunho já virou pergunta
    if (state.is_author && state.phase === "question") this._saveDraft(null);

    // Enquanto o Mestre digita ou alguém está prestes a tocar num quadrado, não recria a tela:
    // cada resposta dos outros gera uma atualização e o toque/teclado se perderia.
    const key = [match.match_id, state.phase, state.question_number, you.is_host, isScreen, state.my_choice].join("|");
    const root = container.querySelector(":scope > .quiz-root");
    const keep = root?.dataset.key === key && (state.phase === "question" || (state.phase === "writing" && you.is_host));

    if (!keep) {
      let body = "";
      if (state.phase === "writing") {
        body = you.is_host
          ? this._formHtml(state)
          : `<div class="cyber-panel quiz-wait"><h2>✍️ Pergunta #${state.question_number}</h2><p class="text-muted">O Mestre está escrevendo... fique de olho!</p></div>`;
        if (state.question_number > 1 || !you.is_host) body += this._rankingHtml(state, room.host_player_id);
      } else if (state.phase === "finished") {
        const top = state.ranking[0]?.score || 0;
        const winners = state.ranking.filter((r) => top > 0 && r.score === top).map((r) => window.escapeHtml(r.name));
        body = `
          <div class="result-banner">
            <h2>${winners.length ? `🏆 ${winners.join(" & ")} ${winners.length > 1 ? "venceram" : "venceu"}!` : "Ninguém pontuou!"}</h2>
          </div>
          ${this._rankingHtml(state, room.host_player_id)}
          ${you.is_host ? `<button id="quiz-restart" class="btn btn-primary btn-lg btn-block">NOVO QUIZ ▸</button>` : ""}`;
      } else {
        body = this._questionHtml(state, canAnswer, isScreen, you.is_host);
        if (state.phase === "reveal") body += this._rankingHtml(state, room.host_player_id);
      }
      container.innerHTML = `<div class="quiz-root ${isScreen ? "screen-stage" : ""}" data-key="${key}">${body}</div>`;
      this._bind(container, state, act);
    }

    const count = container.querySelector("#quiz-count");
    if (count) count.textContent = `${state.answered_count}/${state.respondents_count}`;
    this._startTimer(container, state, you.is_host, send);
    this._feedback(state, match.match_id, isScreen);
  },

  _bind(container, state, act) {
    const form = container.querySelector("#quiz-form");
    if (form) {
      const read = () => {
        const checked = form.querySelector('[name="quiz-correct"]:checked');
        return {
          question: form.querySelector("#quiz-question").value,
          options: [...form.querySelectorAll("[data-quiz-opt]")].map((el) => el.value),
          correct: checked ? Number(checked.value) : null,
        };
      };
      form.addEventListener("input", () => this._saveDraft(read()));
      form.addEventListener("submit", (e) => {
        e.preventDefault();
        const d = read();
        act("ask", { question: d.question, options: d.options, correct_index: d.correct });
      });
    }

    container.querySelectorAll("[data-quiz-choice]:not([disabled])").forEach((btn) => {
      btn.addEventListener("click", () => {
        // Ignora toque duplo enquanto a resposta viaja até o servidor
        if (performance.now() - window._quizLastTap < 600) return;
        window._quizLastTap = performance.now();
        act("answer", { choice: Number(btn.dataset.quizChoice), question_number: state.question_number });
      });
    });

    container.querySelector("#quiz-reveal")?.addEventListener("click", () => act("reveal"));
    container.querySelector("#quiz-next")?.addEventListener("click", () => act("next_question"));
    container.querySelector("#quiz-finish")?.addEventListener("click", () => act("finish"));
    container.querySelector("#quiz-restart")?.addEventListener("click", () => act("restart"));
  },
};
