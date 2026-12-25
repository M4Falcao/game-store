// MODO SALA — jogos para um celular só, passado de mão em mão.
// Roda inteiro no navegador: jogadores, placar e a rodada em andamento ficam salvos no aparelho.
(function () {
  const STORE_KEY = "mangue_sala_v1";
  const esc = (s) => window.escapeHtml(s);
  const C = () => window.SalaContent;

  // ---------------------------------------------------------------- utilidades
  const shuffle = (arr) => {
    const a = arr.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  };
  const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
  const fmtTime = (ms) => {
    const t = Math.max(0, Math.ceil(ms / 1000));
    return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, "0")}`;
  };

  let remoteContent = null;
  async function loadRemote() {
    if (remoteContent) return remoteContent;
    try {
      const r = await fetch("/api/local/content");
      remoteContent = await r.json();
    } catch (_) {
      remoteContent = { ito_themes: ["Coisas boas (1 = ruim, 100 = ótima)"], sintonia_pairs: [["Frio", "Quente"]], artista_words: [] };
    }
    return remoteContent;
  }

  // Som curto (bipe) para a Batata Quente; só toca depois de um toque na tela.
  let audioCtx = null;
  function beep(freq = 880, dur = 0.06, vol = 0.15) {
    try {
      audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)();
      const o = audioCtx.createOscillator();
      const g = audioCtx.createGain();
      o.frequency.value = freq;
      o.type = "square";
      g.gain.value = vol;
      o.connect(g);
      g.connect(audioCtx.destination);
      o.start();
      o.stop(audioCtx.currentTime + dur);
    } catch (_) {}
  }
  const buzz = (ms) => { try { navigator.vibrate && navigator.vibrate(ms); } catch (_) {} };

  // ---------------------------------------------------------------- estado salvo
  function load() {
    try {
      const d = JSON.parse(localStorage.getItem(STORE_KEY) || "{}");
      return { players: d.players || [], scores: d.scores || {}, cur: d.cur || null };
    } catch (_) {
      return { players: [], scores: {}, cur: null };
    }
  }
  const S = load();
  function save() {
    try { localStorage.setItem(STORE_KEY, JSON.stringify(S)); } catch (_) {}
  }
  function addScore(gameId, name, pts) {
    S.scores[gameId] = S.scores[gameId] || {};
    S.scores[gameId][name] = (S.scores[gameId][name] || 0) + pts;
  }

  // ---------------------------------------------------------------- render base
  let root = null;
  let tick = null;
  let onExit = null;

  function stopTick() { if (tick) { clearInterval(tick); tick = null; } }

  function mount(el, exitFn) {
    root = el;
    onExit = exitFn;
  }

  function render() {
    stopTick();
    save();
    if (!root) return;
    if (!S.cur) { renderSetupList(); return; }
    const game = GAMES[S.cur.gameId];
    if (!game) { S.cur = null; render(); return; }
    const st = S.cur.state;
    const out = st ? game.view(st, api) : setupView(game);
    root.innerHTML = `
      <div class="sala">
        <div class="sala-head">
          <h2>${esc(game.title)}</h2>
          <div class="sala-row" style="flex:0 0 auto;">
            ${st ? `<button class="btn btn-ghost btn-sm" data-sala="menu">Placar</button>` : ""}
            <button class="btn btn-ghost btn-sm" data-sala="exit">◀ Sair</button>
          </div>
        </div>
        <div id="sala-body">${out.html}</div>
      </div>`;
    root.querySelector('[data-sala="exit"]').onclick = () => {
      if (S.cur && S.cur.state && !confirm("Sair deste jogo? A rodada atual será perdida.")) return;
      S.cur = null;
      save();
      if (onExit) onExit();
    };
    const menuBtn = root.querySelector('[data-sala="menu"]');
    if (menuBtn) menuBtn.onclick = () => { showScoreOverlay(game); };
    if (out.bind) out.bind(root.querySelector("#sala-body"));
  }

  function renderSetupList() {
    if (onExit) onExit();
  }

  const api = {
    set(state) { S.cur.state = state; render(); },
    update(fn) { fn(S.cur.state); render(); },
    end() { S.cur.state = null; render(); },
    players: () => S.players.slice(),
    addScore,
    scores: (gid) => S.scores[gid] || {},
    every(ms, fn) { stopTick(); tick = setInterval(fn, ms); },
    stopTick,
  };

  function scoreTable(gameId, label = "pts", lowIsGood = false) {
    const sc = S.scores[gameId] || {};
    const rows = S.players.map((n) => [n, sc[n] || 0]).sort((a, b) => (lowIsGood ? a[1] - b[1] : b[1] - a[1]));
    return `<table class="sala-score">${rows.map(([n, v]) => `<tr><td>${esc(n)}</td><td>${v} ${label}</td></tr>`).join("")}</table>`;
  }

  function showScoreOverlay(game) {
    const body = root.querySelector("#sala-body");
    const prev = body.innerHTML;
    body.innerHTML = `
      <div class="sala-box">
        <span class="sala-label">Placar · ${esc(game.title)}</span>
        ${scoreTable(game.id, game.scoreLabel || "pts", game.lowIsGood)}
      </div>
      <div class="sala-stack">
        <button class="btn btn-primary btn-lg btn-block" data-x="back">Voltar ao jogo</button>
        <button class="btn btn-ghost btn-block" data-x="zero">Zerar placar deste jogo</button>
      </div>`;
    body.querySelector('[data-x="back"]').onclick = () => render();
    body.querySelector('[data-x="zero"]').onclick = () => {
      if (confirm("Zerar o placar deste jogo?")) { S.scores[game.id] = {}; render(); }
    };
    void prev;
  }

  // ---------------------------------------------------------------- tela de jogadores e opções
  function playersEditor() {
    return `
      <div class="sala-box">
        <span class="sala-label">Quem vai jogar (${S.players.length})</span>
        <div class="sala-players">
          ${S.players.map((n, i) => `<div class="sala-player"><span>${esc(n)}</span><button class="x" data-del="${i}" aria-label="Remover ${esc(n)}">×</button></div>`).join("") || `<p class="sala-hint">Adicione o nome de cada pessoa da roda.</p>`}
        </div>
        <form class="sala-add" data-add>
          <input class="cyber-input" maxlength="20" placeholder="Nome" autocomplete="off" />
          <button class="btn btn-primary" type="submit">+</button>
        </form>
      </div>`;
  }
  function bindPlayersEditor(el, rerender) {
    el.querySelectorAll("[data-del]").forEach((b) => {
      b.onclick = () => { S.players.splice(Number(b.dataset.del), 1); rerender(); };
    });
    const form = el.querySelector("[data-add]");
    if (form) {
      form.onsubmit = (e) => {
        e.preventDefault();
        const inp = form.querySelector("input");
        const name = inp.value.trim().slice(0, 20);
        if (!name) return;
        if (S.players.some((p) => p.toLowerCase() === name.toLowerCase())) { inp.value = ""; return; }
        S.players.push(name);
        rerender();
        const again = root.querySelector("[data-add] input");
        if (again) again.focus();
      };
    }
  }

  function setupView(game) {
    S.cur.opts = S.cur.opts || game.defaultOpts();
    const opts = S.cur.opts;
    const enough = S.players.length >= game.min;
    return {
      html: `
        <div class="sala-box yellow">
          <span class="sala-label">Como joga</span>
          <p>${game.howTo}</p>
        </div>
        ${playersEditor()}
        ${game.optionsHtml ? `<div class="sala-box"><span class="sala-label">Opções</span>${game.optionsHtml(opts)}</div>` : ""}
        <button class="btn btn-primary btn-lg btn-block" data-start ${enough ? "" : "disabled"}>
          ${enough ? "COMEÇAR ▸" : `PRECISA DE ${game.min}+ JOGADORES`}
        </button>`,
      bind(el) {
        bindPlayersEditor(el, render);
        el.querySelectorAll("[data-opt]").forEach((b) => {
          b.onclick = () => {
            const [k, v] = b.dataset.opt.split("=");
            if (game.multiOpts && game.multiOpts.includes(k)) {
              const set = new Set(opts[k]);
              set.has(v) ? set.delete(v) : set.add(v);
              if (set.size) opts[k] = [...set];
            } else {
              opts[k] = isNaN(Number(v)) || v === "" ? v : Number(v);
            }
            render();
          };
        });
        el.querySelector("[data-start]").onclick = async () => {
          if (S.players.length < game.min) return;
          beep(660, 0.03, 0.02);
          const st = await game.start(S.players.slice(), opts);
          if (st) api.set(st);
        };
      },
    };
  }

  const chips = (key, values, current, multi = false) =>
    `<div class="sala-chips" style="margin-bottom:12px;">${values
      .map(([v, label]) => {
        const on = multi ? current.includes(v) : String(current) === String(v);
        return `<button class="sala-chip ${on ? "on" : ""}" data-opt="${key}=${esc(v)}">${esc(label)}</button>`;
      })
      .join("")}</div>`;

  // Passo "passe o celular": mostra de quem é a vez e, depois do toque, o segredo.
  function passView({ name, idx, total, secretHtml, onNext, nextLabel = "ESCONDER E PASSAR ▸", revealed, onReveal }) {
    if (!revealed) {
      return {
        html: `
          <div class="sala-box ink sala-reveal" data-reveal>
            <span class="sala-label">${idx + 1} de ${total}</span>
            <div class="sala-hint">Passe o celular para</div>
            <div class="sala-big">${esc(name)}</div>
            <div class="sala-hint">Só ${esc(name)} olha. Toque para ver.</div>
          </div>`,
        bind(el) { el.querySelector("[data-reveal]").onclick = onReveal; },
      };
    }
    return {
      html: `
        <div class="sala-box sala-reveal" style="min-height:260px;">${secretHtml}</div>
        <button class="btn btn-primary btn-lg btn-block" data-next>${nextLabel}</button>`,
      bind(el) { el.querySelector("[data-next]").onclick = onNext; },
    };
  }

  // ================================================================= JOGOS
  const GAMES = {};

  // ---------------------------------------------------------------- 1. IMPOSTOR
  GAMES.impostor = {
    id: "impostor",
    title: "Impostor",
    tag: "BLEFE · 3–20",
    min: 3,
    desc: "Todo mundo recebe a mesma palavra secreta, menos o impostor. Conversem, desconfiem e votem em quem está blefando.",
    howTo: "Passe o celular: cada um vê a palavra secreta em segredo, menos o <b>impostor</b>, que só sabe a categoria. Na sua vez, diga uma palavra ligada ao segredo, sem entregar demais. Depois votem em quem acham que é o impostor. Se pegarem, ele ainda pode chutar a palavra para roubar a vitória.",
    defaultOpts: () => ({ cats: Object.keys(C().impostor), qtd: 1, dica: "sim", tempo: 3 }),
    multiOpts: ["cats"],
    optionsHtml(o) {
      const cats = Object.keys(C().impostor).map((c) => [c, c]);
      return `
        <span class="sala-label">Categorias</span>${chips("cats", cats, o.cats, true)}
        <span class="sala-label">Impostores</span>${chips("qtd", [[1, "1"], [2, "2 (6+ jogadores)"]], o.qtd)}
        <span class="sala-label">Impostor vê a categoria?</span>${chips("dica", [["sim", "Sim"], ["nao", "Não, fica no escuro"]], o.dica)}
        <span class="sala-label">Tempo de conversa</span>${chips("tempo", [[0, "Sem tempo"], [2, "2 min"], [3, "3 min"], [5, "5 min"]], o.tempo)}`;
    },
    start(players, o) {
      const cat = pick(o.cats);
      const word = pick(C().impostor[cat]);
      const qtd = players.length >= 6 ? o.qtd : 1;
      const order = players.slice();
      const impostors = shuffle(order).slice(0, qtd);
      return { phase: "reveal", cat, word, impostors, order, i: 0, shown: false, dica: o.dica, tempo: o.tempo, starter: pick(order) };
    },
    view(st, a) {
      if (st.phase === "reveal") {
        const name = st.order[st.i];
        const isImp = st.impostors.includes(name);
        return passView({
          name, idx: st.i, total: st.order.length, revealed: st.shown,
          onReveal: () => a.update((s) => { s.shown = true; }),
          secretHtml: isImp
            ? `<span class="sala-label">Você é</span><div class="sala-big" style="color:var(--red)">O IMPOSTOR</div>
               <p>${st.dica === "sim" ? `Categoria: <b>${esc(st.cat)}</b>` : "Você não sabe nem a categoria. Boa sorte!"}</p>
               <p class="sala-hint">Finja que sabe a palavra.</p>`
            : `<span class="sala-label">Categoria: ${esc(st.cat)}</span><div class="sala-big">${esc(st.word)}</div>
               <p class="sala-hint">Não fale a palavra. Dê dicas sutis.</p>`,
          onNext: () => a.update((s) => {
            s.shown = false;
            s.i += 1;
            if (s.i >= s.order.length) { s.phase = "talk"; s.endAt = s.tempo ? Date.now() + s.tempo * 60000 : null; s.paused = null; }
          }),
        });
      }
      if (st.phase === "talk") {
        const left = st.endAt ? (st.paused != null ? st.paused : st.endAt - Date.now()) : null;
        return {
          html: `
            <div class="sala-box ink">
              <span class="sala-label">Todos viram. Quem começa:</span>
              <div class="sala-big">${esc(st.starter)}</div>
              <p class="sala-hint" style="margin-top:8px;">Em roda, cada um diz uma palavra ligada ao segredo. Deem quantas voltas quiserem.</p>
            </div>
            ${st.endAt ? `<div class="sala-box"><div class="sala-timer" data-t>${fmtTime(left)}</div>
              <div class="sala-row" style="margin-top:12px;"><button class="btn btn-ghost" data-pause>${st.paused != null ? "Continuar" : "Pausar"}</button></div></div>` : ""}
            <button class="btn btn-primary btn-lg btn-block" data-vote>IR PARA A VOTAÇÃO ▸</button>`,
          bind(el) {
            el.querySelector("[data-vote]").onclick = () => a.update((s) => { s.phase = "vote"; s.voted = []; });
            const pb = el.querySelector("[data-pause]");
            if (pb) pb.onclick = () => a.update((s) => {
              if (s.paused != null) { s.endAt = Date.now() + s.paused; s.paused = null; } else { s.paused = s.endAt - Date.now(); }
            });
            if (st.endAt && st.paused == null) {
              let warned = false;
              a.every(250, () => {
                const ms = st.endAt - Date.now();
                const t = el.querySelector("[data-t]");
                if (t) t.textContent = fmtTime(ms);
                if (ms <= 10000 && ms > 0 && !warned) { warned = true; beep(520, 0.1); }
                if (ms <= 0) { a.stopTick(); beep(300, 0.4, 0.2); buzz(400); a.update((s) => { s.phase = "vote"; s.voted = []; }); }
              });
            }
          },
        };
      }
      if (st.phase === "vote") {
        const need = st.impostors.length;
        return {
          html: `
            <div class="sala-box">
              <span class="sala-label">Votação</span>
              <p>Contem até três e apontem. Toque em ${need > 1 ? `quem a roda escolheu (até ${need})` : "quem a roda escolheu"}.</p>
            </div>
            <div class="sala-chips" style="margin-bottom:16px;">
              ${st.order.map((n) => `<button class="sala-chip ${st.voted.includes(n) ? "on" : ""}" data-v="${esc(n)}" style="font-size:1.1rem;padding:12px 16px;">${esc(n)}</button>`).join("")}
            </div>
            <button class="btn btn-primary btn-lg btn-block" data-go ${st.voted.length ? "" : "disabled"}>REVELAR ▸</button>`,
          bind(el) {
            el.querySelectorAll("[data-v]").forEach((b) => {
              b.onclick = () => a.update((s) => {
                const n = b.dataset.v;
                if (s.voted.includes(n)) s.voted = s.voted.filter((x) => x !== n);
                else if (s.voted.length < need) s.voted.push(n);
                else s.voted = [...s.voted.slice(1), n];
              });
            });
            el.querySelector("[data-go]").onclick = () => a.update((s) => {
              s.caught = s.voted.filter((n) => s.impostors.includes(n));
              s.phase = s.caught.length === s.impostors.length ? "guess" : "result";
              if (s.phase === "result") s.winner = "impostor";
            });
          },
        };
      }
      if (st.phase === "guess") {
        return {
          html: `
            <div class="sala-box yellow">
              <span class="sala-label">Pegaram!</span>
              <div class="sala-big">${st.impostors.map(esc).join(" e ")}</div>
              <p style="margin-top:8px;">${st.impostors.length > 1 ? "Eram os impostores" : "Era o impostor"}. Última chance: ${st.impostors.length > 1 ? "eles chutam" : "ele chuta"} a palavra em voz alta.</p>
            </div>
            <div class="sala-box ink"><span class="sala-label">A palavra era (só mostre depois do chute)</span>
              <div class="sala-big" data-w style="filter:blur(14px);cursor:pointer;">${esc(st.word)}</div>
              <p class="sala-hint">Toque para mostrar.</p></div>
            <div class="sala-row">
              <button class="btn btn-danger btn-lg" data-r="hit">Acertou</button>
              <button class="btn btn-green btn-lg" data-r="miss">Errou</button>
            </div>`,
          bind(el) {
            const w = el.querySelector("[data-w]");
            w.onclick = () => { w.style.filter = "none"; };
            el.querySelectorAll("[data-r]").forEach((b) => {
              b.onclick = () => a.update((s) => { s.winner = b.dataset.r === "hit" ? "impostor" : "grupo"; s.phase = "result"; });
            });
          },
        };
      }
      // resultado
      if (!st.scored) {
        st.scored = true;
        if (st.winner === "grupo") st.order.filter((n) => !st.impostors.includes(n)).forEach((n) => a.addScore("impostor", n, 1));
        else st.impostors.forEach((n) => a.addScore("impostor", n, 2));
      }
      const groupWon = st.winner === "grupo";
      return {
        html: `
          <div class="sala-box ${groupWon ? "" : "red"}">
            <span class="sala-label">${groupWon ? "Vitória do grupo" : "Vitória do impostor"}</span>
            <div class="sala-big">${groupWon ? "PEGARAM!" : "ESCAPOU!"}</div>
            <p style="margin-top:8px;">${st.impostors.length > 1 ? "Impostores" : "Impostor"}: <b>${st.impostors.map(esc).join(" e ")}</b> · Palavra: <b>${esc(st.word)}</b> (${esc(st.cat)})</p>
            <p class="sala-hint" style="${groupWon ? "" : "color:#fff"}">${groupWon ? "+1 ponto para cada inocente" : "+2 pontos para o impostor"}</p>
          </div>
          <div class="sala-box"><span class="sala-label">Placar</span>${scoreTable("impostor")}</div>
          <button class="btn btn-primary btn-lg btn-block" data-again>NOVA RODADA ▸</button>
          <button class="btn btn-ghost btn-block" style="margin-top:10px;" data-setup>Mudar jogadores ou opções</button>`,
        bind(el) {
          el.querySelector("[data-again]").onclick = async () => a.set(await GAMES.impostor.start(S.players.slice(), S.cur.opts));
          el.querySelector("[data-setup]").onclick = () => a.end();
        },
      };
    },
  };

  // ---------------------------------------------------------------- 2. BATATA QUENTE
  GAMES.batata = {
    id: "batata",
    title: "Batata Quente",
    tag: "RAPIDEZ · 2–20",
    min: 2,
    scoreLabel: "🥔",
    lowIsGood: true,
    desc: "Aparece um tema. Fale algo dele e passe o celular rápido, antes que a batata exploda na sua mão.",
    howTo: "Aparece um tema, como <b>uma fruta</b>. Quem está com o celular fala algo do tema (sem repetir), toca em <b>PASSAR</b> e entrega para a pessoa ao lado. O tempo é secreto: quando a batata explodir, quem estiver com ela leva uma 🥔. No fim, ganha quem tiver menos batatas.",
    defaultOpts: () => ({ dur: "normal" }),
    optionsHtml(o) {
      return `<span class="sala-label">Duração da bomba</span>${chips("dur", [["curta", "Curta (10–25s)"], ["normal", "Normal (20–45s)"], ["longa", "Longa (35–70s)"]], o.dur)}`;
    },
    start(players, o) {
      return { phase: "ready", prompt: pick(C().batata), holder: Math.floor(Math.random() * players.length), order: players.slice(), dur: o.dur, used: [] };
    },
    view(st, a) {
      if (st.phase === "ready") {
        return {
          html: `
            <div class="sala-box yellow"><span class="sala-label">Tema da rodada</span><div class="sala-big">${esc(st.prompt)}</div></div>
            <div class="sala-box"><span class="sala-label">Começa com</span><div class="sala-big">${esc(st.order[st.holder])}</div></div>
            <div class="sala-row" style="margin-bottom:10px;"><button class="btn btn-ghost" data-swap>Outro tema</button></div>
            <button class="btn btn-primary btn-lg btn-block" data-go>ACENDER A BOMBA ▸</button>`,
          bind(el) {
            el.querySelector("[data-swap]").onclick = () => a.update((s) => { s.prompt = pick(C().batata); });
            el.querySelector("[data-go]").onclick = () => a.update((s) => {
              const r = { curta: [10, 25], normal: [20, 45], longa: [35, 70] }[s.dur] || [20, 45];
              s.total = (r[0] + Math.random() * (r[1] - r[0])) * 1000;
              s.startAt = Date.now();
              s.phase = "hot";
              beep(700, 0.05);
            });
          },
        };
      }
      if (st.phase === "hot") {
        return {
          html: `
            <div class="sala-box yellow" style="padding:12px 18px;"><span class="sala-label">Tema</span><div style="font-size:1.4rem;font-weight:700;">${esc(st.prompt)}</div></div>
            <div class="sala-box ink sala-reveal" data-pass style="min-height:340px;">
              <span class="sala-label">Está com</span>
              <div class="sala-big">${esc(st.order[st.holder])}</div>
              <div class="sala-hint">Fale e toque aqui para passar</div>
              <div style="font-size:3.5rem;">🥔</div>
              <div class="btn btn-yellow btn-lg" style="pointer-events:none;">PASSAR ▸</div>
            </div>`,
          bind(el) {
            el.querySelector("[data-pass]").onclick = () => {
              st.holder = (st.holder + 1) % st.order.length;
              beep(990, 0.03, 0.08);
              const box = el.querySelector("[data-pass] .sala-big");
              if (box) box.textContent = st.order[st.holder];
              save();
            };
            let lastBeep = 0;
            a.every(50, () => {
              const elapsed = Date.now() - st.startAt;
              const frac = elapsed / st.total;
              const gap = Math.max(110, 900 - frac * 800);
              if (Date.now() - lastBeep > gap) { lastBeep = Date.now(); beep(440 + frac * 500, 0.04, 0.12); }
              if (elapsed >= st.total) {
                a.stopTick();
                beep(120, 0.6, 0.3);
                buzz([200, 80, 300]);
                a.update((s) => { s.phase = "boom"; a.addScore("batata", s.order[s.holder], 1); });
              }
            });
          },
        };
      }
      return {
        html: `
          <div class="sala-box red sala-reveal boom" style="min-height:220px;">
            <div style="font-size:4rem;">💥</div>
            <div class="sala-big">BOOM!</div>
            <p>Explodiu com <b>${esc(st.order[st.holder])}</b> (+1 🥔)</p>
          </div>
          <div class="sala-box"><span class="sala-label">Batatas (menos é melhor)</span>${scoreTable("batata", "🥔", true)}</div>
          <button class="btn btn-primary btn-lg btn-block" data-again>PRÓXIMA RODADA ▸</button>`,
        bind(el) {
          el.querySelector("[data-again]").onclick = () => a.update((s) => {
            s.phase = "ready";
            s.used.push(s.prompt);
            const pool = C().batata.filter((p) => !s.used.includes(p));
            s.prompt = pick(pool.length ? pool : C().batata);
          });
        },
      };
    },
  };

  // ---------------------------------------------------------------- 3. MÍMICA RELÂMPAGO
  GAMES.mimica = {
    id: "mimica",
    title: "Mímica Relâmpago",
    tag: "TIMES · 4–20",
    min: 4,
    desc: "Dois times, um minuto por vez. Faça mímica ou descreva sem dizer a palavra; seu time adivinha o máximo que der.",
    howTo: "A roda vira dois times. Na vez do seu time, uma pessoa pega o celular e faz <b>mímica</b> (ou descreve, sem falar a palavra) enquanto o time tenta adivinhar. Toque em <b>ACERTOU</b> ou <b>PULAR</b>. Cada vez dura um minuto e as vezes se alternam.",
    defaultOpts: () => ({ modo: "mimica", nivel: "Fácil", tempo: 60, voltas: 3 }),
    optionsHtml(o) {
      return `
        <span class="sala-label">Modo</span>${chips("modo", [["mimica", "Mímica (sem falar)"], ["descrever", "Descrever (sem dizer a palavra)"]], o.modo)}
        <span class="sala-label">Nível</span>${chips("nivel", [["Fácil", "Fácil"], ["Médio", "Médio"], ["Difícil", "Difícil"], ["Misturado", "Misturado"]], o.nivel)}
        <span class="sala-label">Tempo por vez</span>${chips("tempo", [[45, "45s"], [60, "60s"], [90, "90s"]], o.tempo)}
        <span class="sala-label">Vezes por time</span>${chips("voltas", [[2, "2"], [3, "3"], [4, "4"]], o.voltas)}`;
    },
    start(players, o) {
      const sh = shuffle(players);
      const teams = [sh.filter((_, i) => i % 2 === 0), sh.filter((_, i) => i % 2 === 1)];
      const deck = o.nivel === "Misturado" ? Object.values(C().mimica).flat() : C().mimica[o.nivel];
      return { phase: "teams", teams, pts: [0, 0], turn: 0, actorIdx: [0, 0], played: 0, voltas: o.voltas, tempo: o.tempo, modo: o.modo, deck: shuffle(deck), di: 0 };
    },
    view(st, a) {
      const tName = ["Time Azul", "Time Rosa"];
      const tColor = ["var(--cyan)", "var(--pink)"];
      const scoreBar = `
        <div class="sala-row" style="margin-bottom:14px;">
          ${[0, 1].map((t) => `<div class="sala-box" style="flex:1;margin:0;border-top:10px solid ${tColor[t]};"><span class="sala-label">${tName[t]}</span><div class="sala-huge" style="font-size:3rem;">${st.pts[t]}</div></div>`).join("")}
        </div>`;
      if (st.phase === "teams") {
        return {
          html: `
            ${[0, 1].map((t) => `<div class="sala-box" style="border-left:12px solid ${tColor[t]};"><span class="sala-label">${tName[t]}</span><div class="sala-chips">${st.teams[t].map((n) => `<button class="sala-chip" data-mv="${t}|${esc(n)}">${esc(n)}</button>`).join("")}</div></div>`).join("")}
            <p class="sala-hint" style="margin-bottom:12px;">Toque num nome para trocar de time.</p>
            <div class="sala-row" style="margin-bottom:10px;"><button class="btn btn-ghost" data-mix>Sortear de novo</button></div>
            <button class="btn btn-primary btn-lg btn-block" data-go>COMEÇAR ▸</button>`,
          bind(el) {
            el.querySelectorAll("[data-mv]").forEach((b) => {
              b.onclick = () => a.update((s) => {
                const [t, n] = b.dataset.mv.split("|");
                const from = Number(t);
                if (s.teams[from].length <= 1) return;
                s.teams[from] = s.teams[from].filter((x) => x !== n);
                s.teams[1 - from].push(n);
              });
            });
            el.querySelector("[data-mix]").onclick = () => a.update((s) => {
              const sh = shuffle(s.teams.flat());
              s.teams = [sh.filter((_, i) => i % 2 === 0), sh.filter((_, i) => i % 2 === 1)];
            });
            el.querySelector("[data-go]").onclick = () => a.update((s) => {
              if (s.teams[0].length < 2 || s.teams[1].length < 2) { alert("Cada time precisa de pelo menos 2 pessoas."); return; }
              s.phase = "handoff";
            });
          },
        };
      }
      const actor = st.teams[st.turn][st.actorIdx[st.turn] % st.teams[st.turn].length];
      if (st.phase === "handoff") {
        return {
          html: `${scoreBar}
            <div class="sala-box ink sala-reveal" style="border-left:14px solid ${tColor[st.turn]};">
              <span class="sala-label">Vez do ${tName[st.turn]} · rodada ${Math.floor(st.played / 2) + 1} de ${st.voltas}</span>
              <div class="sala-hint">Passe o celular para</div>
              <div class="sala-big">${esc(actor)}</div>
              <div class="sala-hint">Só ${esc(actor)} olha a tela. ${st.modo === "mimica" ? "Nada de falar!" : "Não pode dizer a palavra."}</div>
            </div>
            <button class="btn btn-primary btn-lg btn-block" data-go>VALENDO! ▸</button>`,
          bind(el) {
            el.querySelector("[data-go]").onclick = () => a.update((s) => { s.phase = "play"; s.endAt = Date.now() + s.tempo * 1000; s.got = []; s.skipped = []; });
          },
        };
      }
      if (st.phase === "play") {
        const word = st.deck[st.di % st.deck.length];
        return {
          html: `
            <div class="sala-timer" data-t style="margin-bottom:12px;">${fmtTime(st.endAt - Date.now())}</div>
            <div class="sala-box sala-reveal" style="min-height:240px;border-left:14px solid ${tColor[st.turn]};">
              <span class="sala-label">${st.modo === "mimica" ? "Faça a mímica de" : "Descreva sem dizer"}</span>
              <div class="sala-big">${esc(word)}</div>
              <span class="sala-hint">${st.got.length} acerto(s)</span>
            </div>
            <div class="sala-row">
              <button class="btn btn-ghost btn-lg" data-skip>PULAR</button>
              <button class="btn btn-green btn-lg" data-hit style="flex:2;">ACERTOU ✓</button>
            </div>`,
          bind(el) {
            el.querySelector("[data-hit]").onclick = () => a.update((s) => { s.got.push(s.deck[s.di % s.deck.length]); s.di += 1; beep(1200, 0.05); });
            el.querySelector("[data-skip]").onclick = () => a.update((s) => { s.skipped.push(s.deck[s.di % s.deck.length]); s.di += 1; });
            a.every(200, () => {
              const ms = st.endAt - Date.now();
              const t = el.querySelector("[data-t]");
              if (t) t.textContent = fmtTime(ms);
              if (ms <= 0) {
                a.stopTick(); beep(250, 0.5, 0.25); buzz(400);
                a.update((s) => { s.pts[s.turn] += s.got.length; s.phase = "turnEnd"; });
              }
            });
          },
        };
      }
      if (st.phase === "turnEnd") {
        const over = st.played + 1 >= st.voltas * 2;
        return {
          html: `${scoreBar}
            <div class="sala-box"><span class="sala-label">Tempo! ${tName[st.turn]} fez ${st.got.length}</span>
              <p>${st.got.map(esc).join(" · ") || "Nenhum acerto desta vez."}</p>
              ${st.skipped.length ? `<p class="sala-hint" style="margin-top:6px;">Pulou: ${st.skipped.map(esc).join(" · ")}</p>` : ""}
            </div>
            <button class="btn btn-primary btn-lg btn-block" data-go>${over ? "VER RESULTADO ▸" : "PRÓXIMO TIME ▸"}</button>`,
          bind(el) {
            el.querySelector("[data-go]").onclick = () => a.update((s) => {
              s.actorIdx[s.turn] += 1;
              s.played += 1;
              s.turn = 1 - s.turn;
              s.phase = s.played >= s.voltas * 2 ? "final" : "handoff";
              if (s.phase === "final") {
                const w = s.pts[0] === s.pts[1] ? -1 : s.pts[0] > s.pts[1] ? 0 : 1;
                if (w >= 0) s.teams[w].forEach((n) => a.addScore("mimica", n, 1));
              }
            });
          },
        };
      }
      const w = st.pts[0] === st.pts[1] ? -1 : st.pts[0] > st.pts[1] ? 0 : 1;
      return {
        html: `${scoreBar}
          <div class="sala-box ${w < 0 ? "yellow" : "ink"}"><span class="sala-label">Resultado</span>
            <div class="sala-big">${w < 0 ? "EMPATE!" : `${tName[w]} VENCEU!`}</div></div>
          <div class="sala-box"><span class="sala-label">Vitórias por pessoa</span>${scoreTable("mimica", "vit.")}</div>
          <button class="btn btn-primary btn-lg btn-block" data-again>JOGAR DE NOVO ▸</button>
          <button class="btn btn-ghost btn-block" style="margin-top:10px;" data-setup>Mudar jogadores ou opções</button>`,
        bind(el) {
          el.querySelector("[data-again]").onclick = () => a.set(GAMES.mimica.start(S.players.slice(), S.cur.opts));
          el.querySelector("[data-setup]").onclick = () => a.end();
        },
      };
    },
  };

  // ---------------------------------------------------------------- 4. QUEM É MAIS PROVÁVEL?
  GAMES.provavel = {
    id: "provavel",
    title: "Quem É Mais Provável?",
    tag: "VOTO SECRETO · 3–20",
    min: 3,
    scoreLabel: "👑",
    desc: "Uma pergunta, um voto secreto de cada um. No fim, o celular revela quem a família escolheu.",
    howTo: "Aparece uma pergunta como <b>quem é mais provável de dormir no meio do filme?</b>. O celular passa de mão em mão e cada um vota em segredo (pode votar em si mesmo). No fim, todo mundo vê o resultado. O mais votado ganha uma 👑.",
    defaultOpts: () => ({}),
    start(players) {
      return { phase: "q", q: pick(C().provavel), order: players.slice(), i: 0, votes: {}, used: [], shown: false };
    },
    view(st, a) {
      if (st.phase === "q") {
        return {
          html: `
            <div class="sala-box yellow"><span class="sala-label">Pergunta</span><div class="sala-big" style="font-size:2rem;">${esc(st.q)}</div></div>
            <div class="sala-row" style="margin-bottom:10px;"><button class="btn btn-ghost" data-swap>Outra pergunta</button></div>
            <button class="btn btn-primary btn-lg btn-block" data-go>COMEÇAR A VOTAÇÃO ▸</button>`,
          bind(el) {
            el.querySelector("[data-swap]").onclick = () => a.update((s) => {
              const pool = C().provavel.filter((p) => !s.used.includes(p) && p !== s.q);
              s.q = pick(pool.length ? pool : C().provavel);
            });
            el.querySelector("[data-go]").onclick = () => a.update((s) => { s.phase = "vote"; s.i = 0; s.votes = {}; s.shown = false; });
          },
        };
      }
      if (st.phase === "vote") {
        const name = st.order[st.i];
        if (!st.shown) {
          return passView({ name, idx: st.i, total: st.order.length, revealed: false, onReveal: () => a.update((s) => { s.shown = true; }) });
        }
        return {
          html: `
            <div class="sala-box"><span class="sala-label">${esc(name)}, vote em segredo</span><p style="font-weight:600;">${esc(st.q)}</p></div>
            <div class="sala-stack">
              ${st.order.map((n) => `<button class="btn btn-lg btn-block" data-v="${esc(n)}">${esc(n)}</button>`).join("")}
            </div>`,
          bind(el) {
            el.querySelectorAll("[data-v]").forEach((b) => {
              b.onclick = () => a.update((s) => {
                s.votes[b.dataset.v] = (s.votes[b.dataset.v] || 0) + 1;
                s.i += 1;
                s.shown = false;
                beep(800, 0.03, 0.05);
                if (s.i >= s.order.length) {
                  s.phase = "result";
                  const max = Math.max(...Object.values(s.votes));
                  Object.entries(s.votes).filter(([, v]) => v === max).forEach(([n]) => a.addScore("provavel", n, 1));
                }
              });
            });
          },
        };
      }
      const max = Math.max(...Object.values(st.votes), 1);
      const ranked = st.order.map((n) => [n, st.votes[n] || 0]).sort((x, y) => y[1] - x[1]);
      const top = ranked.filter(([, v]) => v === ranked[0][1]).map(([n]) => n);
      return {
        html: `
          <div class="sala-box ink"><span class="sala-label">${esc(st.q)}</span>
            <div class="sala-big">👑 ${top.map(esc).join(" e ")}</div></div>
          <div class="sala-box">
            ${ranked.map(([n, v]) => `
              <div style="margin-bottom:10px;"><div style="display:flex;justify-content:space-between;font-weight:600;"><span>${esc(n)}</span><span class="mono">${v}</span></div>
              <div class="sala-bar" style="width:${Math.max(2, (v / max) * 100)}%;"></div></div>`).join("")}
          </div>
          <div class="sala-box"><span class="sala-label">Coroas</span>${scoreTable("provavel", "👑")}</div>
          <button class="btn btn-primary btn-lg btn-block" data-again>PRÓXIMA PERGUNTA ▸</button>`,
        bind(el) {
          el.querySelector("[data-again]").onclick = () => a.update((s) => {
            s.used.push(s.q);
            const pool = C().provavel.filter((p) => !s.used.includes(p));
            s.q = pick(pool.length ? pool : C().provavel);
            s.phase = "q";
          });
        },
      };
    },
  };

  // ---------------------------------------------------------------- 5. ITO NA SALA
  GAMES.ito = {
    id: "ito",
    title: "ITO na Sala",
    tag: "COOPERATIVO · 2–10",
    min: 2,
    scoreLabel: "vit.",
    desc: "O ITO de sempre num celular só: cada um espia seu número, todos dão pistas pelo tema e montam a fila do menor para o maior.",
    howTo: "Cada pessoa espia um número secreto de 1 a 100. Pelo tema da rodada, cada um fala algo que represente seu número (ex.: tema <b>comidas</b>, número alto = comida incrível). Depois, a roda monta a fila do menor para o maior no celular e revela.",
    defaultOpts: () => ({}),
    async start(players) {
      const rc = await loadRemote();
      const nums = shuffle(Array.from({ length: 100 }, (_, i) => i + 1)).slice(0, players.length);
      const secret = {};
      players.forEach((p, i) => { secret[p] = nums[i]; });
      return { phase: "theme", theme: pick(rc.ito_themes), themes: rc.ito_themes, order: players.slice(), secret, i: 0, shown: false, line: [] };
    },
    view(st, a) {
      if (st.phase === "theme") {
        return {
          html: `
            <div class="sala-box yellow"><span class="sala-label">Tema</span><div style="font-size:1.5rem;font-weight:700;">${esc(st.theme)}</div></div>
            <div class="sala-row" style="margin-bottom:10px;"><button class="btn btn-ghost" data-swap>Outro tema</button></div>
            <button class="btn btn-primary btn-lg btn-block" data-go>DISTRIBUIR NÚMEROS ▸</button>`,
          bind(el) {
            el.querySelector("[data-swap]").onclick = () => a.update((s) => { s.theme = pick(s.themes); });
            el.querySelector("[data-go]").onclick = () => a.update((s) => { s.phase = "peek"; });
          },
        };
      }
      if (st.phase === "peek") {
        const name = st.order[st.i];
        return passView({
          name, idx: st.i, total: st.order.length, revealed: st.shown,
          onReveal: () => a.update((s) => { s.shown = true; }),
          secretHtml: `<span class="sala-label">Seu número</span><div class="sala-huge">${st.secret[name]}</div><p class="sala-hint">${esc(st.theme)}</p>`,
          onNext: () => a.update((s) => { s.shown = false; s.i += 1; if (s.i >= s.order.length) s.phase = "build"; }),
        });
      }
      if (st.phase === "build") {
        const left = st.order.filter((n) => !st.line.includes(n));
        return {
          html: `
            <div class="sala-box yellow" style="padding:12px 18px;"><span class="sala-label">Tema</span><b>${esc(st.theme)}</b></div>
            <div class="sala-box"><span class="sala-label">Toque em ordem, do MENOR para o MAIOR</span>
              <div class="sala-chips">${left.map((n) => `<button class="sala-chip" data-add="${esc(n)}" style="font-size:1.05rem;padding:12px 14px;">${esc(n)}</button>`).join("") || `<span class="sala-hint">Todos na fila.</span>`}</div></div>
            <div class="sala-order" style="margin-bottom:16px;">
              ${st.line.map((n, i) => `<div class="sala-order-item"><span class="n">${i + 1}</span><span class="grow">${esc(n)}</span><button class="sala-chip" data-rm="${esc(n)}">×</button></div>`).join("")}
            </div>
            <button class="btn btn-primary btn-lg btn-block" data-go ${left.length ? "disabled" : ""}>REVELAR ▸</button>`,
          bind(el) {
            el.querySelectorAll("[data-add]").forEach((b) => { b.onclick = () => a.update((s) => { s.line.push(b.dataset.add); }); });
            el.querySelectorAll("[data-rm]").forEach((b) => { b.onclick = () => a.update((s) => { s.line = s.line.filter((x) => x !== b.dataset.rm); }); });
            el.querySelector("[data-go]").onclick = () => a.update((s) => { s.phase = "reveal"; s.rev = 0; });
          },
        };
      }
      const ok = st.line.every((n, i) => i === 0 || st.secret[st.line[i - 1]] < st.secret[n]);
      const allShown = st.rev >= st.line.length;
      if (allShown && !st.scored) {
        st.scored = true;
        if (ok) st.order.forEach((n) => a.addScore("ito", n, 1));
      }
      return {
        html: `
          <div class="sala-order" style="margin-bottom:16px;">
            ${st.line.map((n, i) => {
              const shown = i < st.rev;
              const bad = shown && i > 0 && st.secret[st.line[i - 1]] > st.secret[n];
              return `<div class="sala-order-item ${shown ? (bad ? "bad" : "ok") : ""}"><span class="n">${i + 1}</span><span class="grow">${esc(n)}</span><b class="mono" style="font-size:1.3rem;">${shown ? st.secret[n] : "?"}</b></div>`;
            }).join("")}
          </div>
          ${allShown ? `<div class="sala-box ${ok ? "ink" : "red"}"><div class="sala-big">${ok ? "SINTONIA PERFEITA!" : "QUASE!"}</div><p style="margin-top:6px;">${ok ? "A fila ficou toda em ordem." : "Alguém ficou fora do lugar."}</p></div>
            <button class="btn btn-primary btn-lg btn-block" data-again>NOVA RODADA ▸</button>`
            : `<button class="btn btn-primary btn-lg btn-block" data-next>REVELAR PRÓXIMO ▸</button>
               <button class="btn btn-ghost btn-block" style="margin-top:10px;" data-all>Revelar todos</button>`}`,
        bind(el) {
          const n = el.querySelector("[data-next]");
          if (n) n.onclick = () => a.update((s) => { s.rev += 1; beep(700, 0.04, 0.06); });
          const all = el.querySelector("[data-all]");
          if (all) all.onclick = () => a.update((s) => { s.rev = s.line.length; });
          const ag = el.querySelector("[data-again]");
          if (ag) ag.onclick = async () => a.set(await GAMES.ito.start(S.players.slice(), {}));
        },
      };
    },
  };

  // ---------------------------------------------------------------- 6. SINTONIA NA SALA
  function dialSvg(value, target, showTarget) {
    // value e target de 0 a 100; 0 = esquerda, 100 = direita
    const cx = 150, cy = 150, r = 130;
    const pt = (v, rr) => {
      const ang = Math.PI - (v / 100) * Math.PI;
      return [cx + rr * Math.cos(ang), cy - rr * Math.sin(ang)];
    };
    const wedge = (a0, a1, color) => {
      const [x0, y0] = pt(Math.max(0, a0), r);
      const [x1, y1] = pt(Math.min(100, a1), r);
      return `<path d="M${cx},${cy} L${x0},${y0} A${r},${r} 0 0 1 ${x1},${y1} Z" fill="${color}" stroke="#111" stroke-width="2"/>`;
    };
    let zones = "";
    if (showTarget) {
      zones += wedge(target - 18, target + 18, "#fff3b0");
      zones += wedge(target - 11, target + 11, "#ffd400");
      zones += wedge(target - 4, target + 4, "#111");
    }
    const [px, py] = pt(value, r - 8);
    return `
      <svg class="sala-dial" viewBox="0 0 300 165" data-dial>
        <path d="M${cx - r},${cy} A${r},${r} 0 0 1 ${cx + r},${cy} Z" fill="#fff" stroke="#111" stroke-width="4"/>
        ${zones}
        ${value != null ? `<line x1="${cx}" y1="${cy}" x2="${px}" y2="${py}" stroke="#e0261b" stroke-width="7"/><rect x="${cx - 9}" y="${cy - 9}" width="18" height="18" fill="#111"/>` : ""}
      </svg>`;
  }
  const sintoniaPts = (v, t) => { const d = Math.abs(v - t); return d <= 4 ? 4 : d <= 11 ? 3 : d <= 18 ? 2 : 0; };

  GAMES.sintonia = {
    id: "sintonia",
    title: "Sintonia na Sala",
    tag: "COOPERATIVO · 2–20",
    min: 2,
    desc: "Um vê o alvo escondido na escala e dá uma dica; a roda gira o ponteiro no celular e tenta acertar o centro.",
    howTo: "Em cada rodada, uma pessoa (o <b>Psíquico</b>) vê onde está o alvo entre dois extremos, como <b>Frio ↔ Quente</b>, e dá uma dica em voz alta (ex.: <b>café</b>). A roda arrasta o ponteiro até onde acha que está o alvo. Centro vale 4, perto vale 3, borda vale 2.",
    defaultOpts: () => ({ rodadas: 7 }),
    optionsHtml(o) { return `<span class="sala-label">Rodadas</span>${chips("rodadas", [[5, "5"], [7, "7"], [10, "10"]], o.rodadas)}`; },
    async start(players, o) {
      const rc = await loadRemote();
      const pairs = shuffle(rc.sintonia_pairs);
      return { phase: "handoff", order: shuffle(players), round: 0, rounds: o.rodadas, pairs, total: 0, history: [], ...GAMES.sintonia.newRound() };
    },
    newRound() { return { target: 10 + Math.floor(Math.random() * 81), value: 50, shown: false }; },
    view(st, a) {
      const pair = st.pairs[st.round % st.pairs.length];
      const psychic = st.order[st.round % st.order.length];
      const ends = `<div class="sala-row" style="justify-content:space-between;font-weight:700;margin-top:6px;"><span>◀ ${esc(pair[0])}</span><span>${esc(pair[1])} ▶</span></div>`;
      const head = `<div class="sala-row" style="margin-bottom:12px;"><div class="sala-box" style="flex:1;margin:0;padding:10px 14px;"><span class="sala-label">Rodada</span><b>${st.round + 1}/${st.rounds}</b></div><div class="sala-box" style="flex:1;margin:0;padding:10px 14px;"><span class="sala-label">Pontos</span><b>${st.total}</b></div></div>`;
      if (st.phase === "handoff") {
        if (!st.shown) return passView({ name: psychic, idx: st.round, total: st.rounds, revealed: false, onReveal: () => a.update((s) => { s.shown = true; }) });
        return {
          html: `${head}
            <div class="sala-box"><span class="sala-label">${esc(psychic)}, você é o Psíquico. O alvo está aqui:</span>${dialSvg(null, st.target, true)}${ends}</div>
            <p class="sala-hint" style="margin-bottom:12px;">Pense numa dica que fique nesse ponto entre os dois extremos.</p>
            <button class="btn btn-primary btn-lg btn-block" data-go>ESCONDER E DAR A DICA ▸</button>`,
          bind(el) { el.querySelector("[data-go]").onclick = () => a.update((s) => { s.phase = "guess"; s.shown = false; }); },
        };
      }
      if (st.phase === "guess") {
        return {
          html: `${head}
            <div class="sala-box"><span class="sala-label">Dica de ${esc(psychic)}. Arrastem o ponteiro</span>${dialSvg(st.value, st.target, false)}${ends}
              <input type="range" min="0" max="100" value="${st.value}" class="cyber-slider" data-range style="width:100%;margin-top:12px;accent-color:#111;" />
              <div class="sala-row" style="margin-top:10px;"><button class="btn btn-ghost" data-fine="-1">◀ 1</button><button class="btn btn-ghost" data-fine="1">1 ▶</button></div>
            </div>
            <button class="btn btn-primary btn-lg btn-block" data-go>TRAVAR E REVELAR ▸</button>`,
          bind(el) {
            const redraw = () => {
              const box = el.querySelector("[data-dial]");
              box.outerHTML = dialSvg(st.value, st.target, false);
              bindDrag();
              el.querySelector("[data-range]").value = st.value;
            };
            const bindDrag = () => {
              const svg = el.querySelector("[data-dial]");
              const setFrom = (ev) => {
                const rect = svg.getBoundingClientRect();
                const p = ev.touches ? ev.touches[0] : ev;
                const x = ((p.clientX - rect.left) / rect.width) * 300 - 150;
                const y = 150 - ((p.clientY - rect.top) / rect.height) * 165;
                let ang = Math.atan2(Math.max(0, y), x);
                st.value = Math.round(((Math.PI - ang) / Math.PI) * 100);
                st.value = Math.min(100, Math.max(0, st.value));
                redraw();
              };
              let drag = false;
              svg.onpointerdown = (e) => { drag = true; setFrom(e); };
              svg.onpointermove = (e) => { if (drag) setFrom(e); };
              svg.onpointerup = () => { drag = false; save(); };
              svg.onpointerleave = () => { drag = false; };
            };
            bindDrag();
            el.querySelector("[data-range]").oninput = (e) => { st.value = Number(e.target.value); redraw(); };
            el.querySelectorAll("[data-fine]").forEach((b) => { b.onclick = () => { st.value = Math.min(100, Math.max(0, st.value + Number(b.dataset.fine))); redraw(); save(); }; });
            el.querySelector("[data-go]").onclick = () => a.update((s) => {
              const p = sintoniaPts(s.value, s.target);
              s.total += p;
              s.history.push(p);
              s.phase = "reveal";
              beep(p >= 3 ? 1100 : 400, 0.15);
            });
          },
        };
      }
      if (st.phase === "reveal") {
        const p = st.history[st.history.length - 1];
        const last = st.round + 1 >= st.rounds;
        return {
          html: `${head}
            <div class="sala-box">${dialSvg(st.value, st.target, true)}${ends}</div>
            <div class="sala-box ${p >= 3 ? "ink" : p ? "yellow" : "red"}"><div class="sala-big">+${p} ${p === 4 ? "NA MOSCA!" : p === 3 ? "PERTINHO!" : p === 2 ? "QUASE" : "LONGE"}</div></div>
            <button class="btn btn-primary btn-lg btn-block" data-go>${last ? "VER RESULTADO ▸" : "PRÓXIMA RODADA ▸"}</button>`,
          bind(el) {
            el.querySelector("[data-go]").onclick = () => a.update((s) => {
              if (s.round + 1 >= s.rounds) { s.phase = "final"; return; }
              s.round += 1;
              Object.assign(s, GAMES.sintonia.newRound());
              s.phase = "handoff";
            });
          },
        };
      }
      const max = st.rounds * 4;
      const pct = st.total / max;
      return {
        html: `
          <div class="sala-box ink"><span class="sala-label">Resultado da roda</span>
            <div class="sala-huge">${st.total}<span style="font-size:1.5rem;"> / ${max}</span></div>
            <p style="margin-top:8px;">${pct >= 0.75 ? "Telepatia total. Vocês são uma mente só!" : pct >= 0.5 ? "Boa sintonia!" : pct >= 0.3 ? "Dá para melhorar a conexão." : "Cada um numa frequência diferente."}</p></div>
          <button class="btn btn-primary btn-lg btn-block" data-again>JOGAR DE NOVO ▸</button>
          <button class="btn btn-ghost btn-block" style="margin-top:10px;" data-setup>Mudar jogadores ou opções</button>`,
        bind(el) {
          el.querySelector("[data-again]").onclick = async () => a.set(await GAMES.sintonia.start(S.players.slice(), S.cur.opts));
          el.querySelector("[data-setup]").onclick = () => a.end();
        },
      };
    },
  };


  // ---------------------------------------------------------------- 7. ARTISTA FALSO NA SALA
  const AF_COLORS = ["#1f3dff", "#ff2d6f", "#00995a", "#ff7b00", "#7a2cff", "#e0261b", "#0a8fb8", "#111111", "#c99700", "#d6249f", "#14806f", "#8a4b14"];
  function drawStrokes(canvas, strokes) {
    const ctx = canvas.getContext("2d");
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    for (const s of strokes) {
      if (!s.p || s.p.length < 2) continue;
      ctx.strokeStyle = s.c; ctx.lineWidth = 6; ctx.lineCap = "round"; ctx.lineJoin = "round";
      ctx.beginPath();
      ctx.moveTo(s.p[0][0], s.p[0][1]);
      for (let i = 1; i < s.p.length; i++) ctx.lineTo(s.p[i][0], s.p[i][1]);
      ctx.stroke();
    }
  }
  GAMES.artista = {
    id: "artista",
    title: "Artista Falso na Sala",
    tag: "DESENHO · 3–12",
    min: 3,
    desc: "Todos desenham juntos a mesma palavra secreta, um traço por vez, no mesmo celular. Só o artista falso não sabe o que está desenhando.",
    howTo: "Cada um espia a palavra secreta, menos o <b>artista falso</b>, que só vê a categoria. Depois o celular passa de mão em mão e cada um faz <b>um único traço</b> no desenho, em duas voltas. No fim, votem em quem é o falso. Se pegarem, ele pode chutar a palavra para roubar a vitória.",
    defaultOpts: () => ({ voltas: 2 }),
    optionsHtml(o) { return `<span class="sala-label">Voltas de traços</span>${chips("voltas", [[1, "1"], [2, "2"], [3, "3"]], o.voltas)}`; },
    async start(players, o) {
      const rc = await loadRemote();
      const words = rc.artista_words && rc.artista_words.length ? rc.artista_words : Object.entries(C().impostor).flatMap(([c, ws]) => ws.map((w) => [c, w]));
      const [cat, word] = pick(words);
      const colors = {};
      players.forEach((p, i) => { colors[p] = AF_COLORS[i % AF_COLORS.length]; });
      return { phase: "reveal", cat, word, impostors: [pick(players)], order: players.slice(), i: 0, shown: false, colors, strokes: [], turn: 0, voltas: o.voltas, pending: null };
    },
    view(st, a) {
      if (st.phase === "reveal") {
        const name = st.order[st.i];
        const fake = st.impostors.includes(name);
        return passView({
          name, idx: st.i, total: st.order.length, revealed: st.shown,
          onReveal: () => a.update((s) => { s.shown = true; }),
          secretHtml: fake
            ? `<span class="sala-label">Você é</span><div class="sala-big" style="color:var(--red)">O ARTISTA FALSO</div><p>Categoria: <b>${esc(st.cat)}</b></p><p class="sala-hint">Desenhe algo que pareça certo.</p>`
            : `<span class="sala-label">Categoria: ${esc(st.cat)}</span><div class="sala-big">${esc(st.word)}</div><p class="sala-hint">Seu traço é <b style="color:${st.colors[name]}">desta cor</b>. Ajude sem entregar demais.</p>`,
          onNext: () => a.update((s) => { s.shown = false; s.i += 1; if (s.i >= s.order.length) { s.phase = "draw"; s.drawShown = false; } }),
        });
      }
      if (st.phase === "draw") {
        const total = st.order.length * st.voltas;
        const name = st.order[st.turn % st.order.length];
        if (!st.drawShown) {
          return passView({ name, idx: st.turn, total, revealed: false, onReveal: () => a.update((s) => { s.drawShown = true; s.pending = null; }) });
        }
        return {
          html: `
            <div class="sala-box" style="padding:12px;">
              <span class="sala-label"><span style="display:inline-block;width:12px;height:12px;background:${st.colors[name]};"></span> ${esc(name)} · faça 1 traço sem tirar o dedo · ${st.turn + 1}/${total}</span>
              <canvas data-cv width="600" height="420" style="width:100%;height:auto;border:3px solid #111;touch-action:none;display:block;background:#fff;"></canvas>
            </div>
            <div class="sala-row">
              <button class="btn btn-ghost btn-lg" data-undo ${st.pending ? "" : "disabled"}>Desfazer</button>
              <button class="btn btn-primary btn-lg" data-ok ${st.pending ? "" : "disabled"} style="flex:2;">CONFIRMAR TRAÇO ▸</button>
            </div>`,
          bind(el) {
            const cv = el.querySelector("[data-cv]");
            const all = () => (st.pending ? [...st.strokes, st.pending] : st.strokes);
            drawStrokes(cv, all());
            let cur = null;
            const pos = (e) => {
              const r = cv.getBoundingClientRect();
              return [Math.round(((e.clientX - r.left) / r.width) * cv.width), Math.round(((e.clientY - r.top) / r.height) * cv.height)];
            };
            cv.onpointerdown = (e) => {
              if (st.pending) return;
              cv.setPointerCapture(e.pointerId);
              cur = { c: st.colors[name], p: [pos(e)] };
            };
            cv.onpointermove = (e) => { if (!cur) return; cur.p.push(pos(e)); drawStrokes(cv, [...st.strokes, cur]); };
            cv.onpointerup = () => {
              if (!cur) return;
              if (cur.p.length > 1) a.update((s) => { s.pending = cur; });
              cur = null;
            };
            el.querySelector("[data-undo]").onclick = () => a.update((s) => { s.pending = null; });
            el.querySelector("[data-ok]").onclick = () => a.update((s) => {
              s.strokes.push(s.pending); s.pending = null; s.turn += 1; s.drawShown = false;
              if (s.turn >= s.order.length * s.voltas) { s.phase = "vote"; s.voted = []; }
            });
          },
        };
      }
      if (st.phase === "vote") {
        return {
          html: `
            <div class="sala-box" style="padding:12px;"><span class="sala-label">O desenho final</span>
              <canvas data-cv width="600" height="420" style="width:100%;height:auto;border:3px solid #111;display:block;"></canvas></div>
            <div class="sala-box"><span class="sala-label">Quem é o artista falso? Toque em quem a roda escolheu</span>
              <div class="sala-chips">${st.order.map((n) => `<button class="sala-chip ${st.voted.includes(n) ? "on" : ""}" data-v="${esc(n)}" style="font-size:1.05rem;padding:12px 14px;"><span style="display:inline-block;width:10px;height:10px;background:${st.colors[n]};margin-right:6px;"></span>${esc(n)}</button>`).join("")}</div></div>
            <button class="btn btn-primary btn-lg btn-block" data-go ${st.voted.length ? "" : "disabled"}>REVELAR ▸</button>`,
          bind(el) {
            drawStrokes(el.querySelector("[data-cv]"), st.strokes);
            el.querySelectorAll("[data-v]").forEach((b) => { b.onclick = () => a.update((s) => { s.voted = [b.dataset.v]; }); });
            el.querySelector("[data-go]").onclick = () => a.update((s) => {
              const caught = s.impostors.includes(s.voted[0]);
              s.phase = caught ? "guess" : "result";
              if (!caught) s.winner = "impostor";
            });
          },
        };
      }
      if (st.phase === "guess") {
        return GAMES.impostor.view(st, a);
      }
      if (!st.scored) {
        st.scored = true;
        if (st.winner === "grupo") st.order.filter((n) => !st.impostors.includes(n)).forEach((n) => a.addScore("artista", n, 1));
        else st.impostors.forEach((n) => a.addScore("artista", n, 2));
      }
      const groupWon = st.winner === "grupo";
      return {
        html: `
          <div class="sala-box" style="padding:12px;"><canvas data-cv width="600" height="420" style="width:100%;height:auto;border:3px solid #111;display:block;"></canvas></div>
          <div class="sala-box ${groupWon ? "" : "red"}">
            <span class="sala-label">${groupWon ? "Vitória do grupo" : "Vitória do artista falso"}</span>
            <div class="sala-big">${groupWon ? "PEGARAM!" : "ENGANOU TODO MUNDO!"}</div>
            <p style="margin-top:8px;">Artista falso: <b>${esc(st.impostors[0])}</b> · Palavra: <b>${esc(st.word)}</b></p>
          </div>
          <div class="sala-box"><span class="sala-label">Placar</span>${scoreTable("artista")}</div>
          <button class="btn btn-primary btn-lg btn-block" data-again>NOVA RODADA ▸</button>`,
        bind(el) {
          drawStrokes(el.querySelector("[data-cv]"), st.strokes);
          el.querySelector("[data-again]").onclick = async () => a.set(await GAMES.artista.start(S.players.slice(), S.cur.opts));
        },
      };
    },
  };

  // ---------------------------------------------------------------- VERDADE OU DESAFIO (família)
  const VD_TRUTHS = [
    "Qual foi a coisa mais engraçada que já te aconteceu?", "Qual comida você comeria todo dia sem enjoar?",
    "Se pudesse ter um superpoder, qual seria?", "Qual foi o melhor presente que você já ganhou?",
    "Qual é seu desenho ou filme favorito de todos os tempos?", "Quem desta roda te faz rir mais?",
    "Qual foi o maior mico que você já pagou?", "Se fosse um animal, qual seria e por quê?",
    "Qual música você canta no chuveiro?", "Qual é o seu maior medo bobo?",
    "Se ganhasse um milhão, qual a primeira coisa que compraria?", "Qual foi a viagem mais legal que você já fez?",
    "Qual é a sua mania mais estranha?", "O que você queria ser quando era criança?",
    "Qual é o apelido mais engraçado que já te deram?", "Qual foi o sonho mais maluco que você lembra?",
    "Qual comida você odeia e ninguém acredita?", "Se pudesse jantar com qualquer pessoa do mundo, quem seria?",
    "Qual foi a última vez que você chorou de rir?", "Qual é a sua lembrança favorita com alguém desta roda?",
    "Que talento escondido você tem?", "Qual regra de casa você quebraria se pudesse?",
    "Qual foi a maior bronca que você já levou?", "Que lugar do mundo você mais quer conhecer?",
    "Qual é a coisa mais corajosa que você já fez?", "Que mentirinha você já contou para escapar de algo?",
    "Qual personagem você gostaria de ser por um dia?", "O que te deixa de mau humor na hora?",
    "Qual foi o melhor dia da sua vida até agora?", "Se pudesse mudar seu nome, qual escolheria?",
  ];
  const VD_DARES = [
    "Imite um animal por 10 segundos e a roda adivinha qual é.", "Fale o alfabeto de trás para frente até a letra M.",
    "Dance sem música por 15 segundos.", "Fale como um robô até sua próxima vez.",
    "Faça a sua melhor careta e segure por 5 segundos.", "Cante o refrão de uma música que todo mundo conhece.",
    "Conte uma piada. Se ninguém rir, conte outra.", "Imite alguém desta roda e deixe adivinharem quem é.",
    "Faça 10 polichinelos.", "Fique numa perna só até sua próxima vez de jogar.",
    "Diga um trava-língua três vezes rápido: o rato roeu a roupa do rei de Roma.", "Faça uma pose de estátua e não se mexa por 20 segundos.",
    "Dê um elogio sincero para cada pessoa da roda.", "Narre o que está acontecendo na sala como num jogo de futebol, por 20 segundos.",
    "Ande pela sala como um pinguim.", "Fale só cantando até a próxima rodada.",
    "Faça um discurso de 20 segundos sobre a sua comida favorita.", "Desenhe algo no ar e a roda tenta adivinhar.",
    "Imite um apresentador de jornal dando uma notícia sobre a família.", "Tente fazer todo mundo rir em 30 segundos.",
    "Fale três coisas boas sobre a pessoa à sua direita.", "Faça a dança da galinha.",
    "Diga 5 frutas em 10 segundos.", "Faça barulho de 3 animais diferentes seguidos.",
    "Fale com sotaque diferente até a sua próxima vez.", "Dê um abraço em grupo puxado por você.",
    "Conte até 20 pulando os números que têm 3.", "Faça a sua melhor imitação de um super-herói chegando.",
    "Equilibre um objeto (sem quebrar!) na cabeça por 10 segundos.", "Invente uma música de 4 versos sobre quem está à sua esquerda.",
  ];
  GAMES.verdade = {
    id: "verdade",
    title: "Verdade ou Desafio",
    tag: "BRINCADEIRA · 2–20",
    min: 2,
    desc: "Na sua vez, escolha verdade ou desafio. Perguntas e desafios leves, para criança e adulto jogarem juntos.",
    howTo: "Na sua vez, escolha <b>VERDADE</b> (responde uma pergunta) ou <b>DESAFIO</b> (faz uma tarefa engraçada). Quem cumpre ganha 1 ponto. Pode passar, mas aí não pontua. Tudo é leve, pensado para a família toda.",
    defaultOpts: () => ({ modo: "ambos" }),
    optionsHtml(o) { return `<span class="sala-label">Cartas</span>${chips("modo", [["ambos", "Verdade e desafio"], ["verdade", "Só verdade"], ["desafio", "Só desafio"]], o.modo)}`; },
    start(players, o) {
      return { phase: "choose", order: shuffle(players), turn: 0, modo: o.modo, card: null, kind: null, usedT: [], usedD: [] };
    },
    view(st, a) {
      const name = st.order[st.turn % st.order.length];
      const draw = (s, kind) => {
        const deck = kind === "verdade" ? VD_TRUTHS : VD_DARES;
        const used = kind === "verdade" ? s.usedT : s.usedD;
        let pool = deck.filter((c) => !used.includes(c));
        if (!pool.length) { used.length = 0; pool = deck; }
        s.card = pick(pool); used.push(s.card); s.kind = kind; s.phase = "card";
      };
      if (st.phase === "choose") {
        const opts = st.modo === "ambos" ? ["verdade", "desafio"] : [st.modo];
        return {
          html: `
            <div class="sala-box ink sala-reveal" style="min-height:200px;">
              <span class="sala-label">Vez de</span><div class="sala-big">${esc(name)}</div>
            </div>
            <div class="sala-stack">
              ${opts.map((k) => `<button class="btn ${k === "verdade" ? "btn-primary" : "btn-pink"} btn-lg btn-block" data-k="${k}" style="min-height:72px;font-size:1.2rem;">${k === "verdade" ? "VERDADE" : "DESAFIO"}</button>`).join("")}
              ${opts.length > 1 ? `<button class="btn btn-ghost btn-block" data-k="sorte">Deixa a sorte escolher</button>` : ""}
            </div>`,
          bind(el) {
            el.querySelectorAll("[data-k]").forEach((b) => {
              b.onclick = () => a.update((s) => { const k = b.dataset.k === "sorte" ? pick(["verdade", "desafio"]) : b.dataset.k; draw(s, k); });
            });
          },
        };
      }
      return {
        html: `
          <div class="sala-box ${st.kind === "verdade" ? "" : "yellow"} sala-reveal" style="min-height:260px;">
            <span class="sala-label">${esc(name)} · ${st.kind === "verdade" ? "Verdade" : "Desafio"}</span>
            <div style="font-size:1.7rem;font-weight:700;line-height:1.2;">${esc(st.card)}</div>
          </div>
          <div class="sala-row" style="margin-bottom:10px;">
            <button class="btn btn-ghost btn-lg" data-pass>Passou</button>
            <button class="btn btn-green btn-lg" data-ok style="flex:2;">CUMPRIU +1</button>
          </div>
          <button class="btn btn-ghost btn-block" data-other>Trocar carta</button>`,
        bind(el) {
          const next = (s) => { s.turn += 1; s.phase = "choose"; s.card = null; };
          el.querySelector("[data-ok]").onclick = () => a.update((s) => { a.addScore("verdade", name, 1); beep(1000, 0.05); next(s); });
          el.querySelector("[data-pass]").onclick = () => a.update(next);
          el.querySelector("[data-other]").onclick = () => a.update((s) => draw(s, s.kind));
        },
      };
    },
  };

  // ---------------------------------------------------------------- NA TESTA
  GAMES.testa = {
    id: "testa",
    title: "Na Testa",
    tag: "ADIVINHA · 2–20",
    min: 2,
    desc: "Coloque o celular na testa sem olhar. A roda dá dicas e você tenta adivinhar o máximo de palavras em um minuto.",
    howTo: "Na sua vez, segure o celular na testa com a tela virada para a roda. Todos dão dicas (sem falar a palavra) e você tenta adivinhar. Sem olhar, toque na <b>metade de baixo</b> da tela quando acertar e na <b>metade de cima</b> para passar. Cada acerto vale 1 ponto.",
    defaultOpts: () => ({ cats: Object.keys(C().impostor), tempo: 60 }),
    multiOpts: ["cats"],
    optionsHtml(o) {
      return `<span class="sala-label">Categorias</span>${chips("cats", Object.keys(C().impostor).map((c) => [c, c]), o.cats, true)}
        <span class="sala-label">Tempo por vez</span>${chips("tempo", [[45, "45s"], [60, "60s"], [90, "90s"]], o.tempo)}`;
    },
    start(players, o) {
      const deck = shuffle(o.cats.flatMap((c) => C().impostor[c].map((w) => [c, w])));
      return { phase: "handoff", order: shuffle(players), turn: 0, deck, di: 0, tempo: o.tempo };
    },
    view(st, a) {
      const name = st.order[st.turn % st.order.length];
      if (st.phase === "handoff") {
        return {
          html: `
            <div class="sala-box ink sala-reveal">
              <span class="sala-label">Vez de</span><div class="sala-big">${esc(name)}</div>
              <p class="sala-hint">Coloque o celular na testa, com a tela virada para a roda. Quem dá dica não pode falar a palavra.</p>
            </div>
            <button class="btn btn-primary btn-lg btn-block" data-go>VALENDO! ▸</button>`,
          bind(el) { el.querySelector("[data-go]").onclick = () => a.update((s) => { s.phase = "play"; s.endAt = Date.now() + s.tempo * 1000; s.got = []; s.skipped = []; }); },
        };
      }
      if (st.phase === "play") {
        const [cat, word] = st.deck[st.di % st.deck.length];
        return {
          html: `
            <div style="position:relative;">
              <div class="sala-box red" data-skip style="min-height:150px;display:flex;align-items:center;justify-content:center;cursor:pointer;margin-bottom:0;">
                <div style="text-align:center;"><div class="sala-label">TOQUE AQUI PARA PASSAR</div><div class="sala-timer" data-t style="font-size:2.2rem;">${fmtTime(st.endAt - Date.now())}</div></div>
              </div>
              <div class="sala-box sala-reveal" style="min-height:200px;margin:0;border-top:0;">
                <span class="sala-label">${esc(cat)}</span>
                <div class="sala-big" style="font-size:3rem;">${esc(word)}</div>
              </div>
              <div class="sala-box" data-hit style="min-height:150px;display:flex;align-items:center;justify-content:center;cursor:pointer;background:var(--green);color:#fff;border-top:0;">
                <div style="text-align:center;"><div class="sala-big" style="font-size:2rem;">ACERTOU ✓</div><div class="sala-label">${st.got.length} acerto(s)</div></div>
              </div>
            </div>`,
          bind(el) {
            el.querySelector("[data-hit]").onclick = () => a.update((s) => { s.got.push(s.deck[s.di % s.deck.length][1]); s.di += 1; beep(1200, 0.06); buzz(60); });
            el.querySelector("[data-skip]").onclick = () => a.update((s) => { s.skipped.push(s.deck[s.di % s.deck.length][1]); s.di += 1; beep(300, 0.05); });
            a.every(200, () => {
              const ms = st.endAt - Date.now();
              const t = el.querySelector("[data-t]");
              if (t) t.textContent = fmtTime(ms);
              if (ms <= 0) { a.stopTick(); beep(250, 0.5, 0.25); buzz(400); a.update((s) => { a.addScore("testa", name, s.got.length); s.phase = "end"; }); }
            });
          },
        };
      }
      return {
        html: `
          <div class="sala-box ink"><span class="sala-label">Tempo! ${esc(name)} acertou</span><div class="sala-huge">${st.got.length}</div>
            <p style="margin-top:8px;">${st.got.map(esc).join(" · ") || "Nenhuma desta vez."}</p>
            ${st.skipped.length ? `<p class="sala-hint">Passou: ${st.skipped.map(esc).join(" · ")}</p>` : ""}</div>
          <div class="sala-box"><span class="sala-label">Placar</span>${scoreTable("testa")}</div>
          <button class="btn btn-primary btn-lg btn-block" data-go>PRÓXIMA PESSOA ▸</button>`,
        bind(el) { el.querySelector("[data-go]").onclick = () => a.update((s) => { s.turn += 1; s.phase = "handoff"; }); },
      };
    },
  };

  // ---------------------------------------------------------------- DESENHA AÍ
  const DA_WORDS = ["Casa", "Sol", "Gato", "Bicicleta", "Árvore", "Peixe", "Bolo de aniversário", "Avião", "Óculos", "Guarda-chuva",
    "Sorvete", "Foguete", "Castelo", "Dinossauro", "Coração", "Montanha", "Carro", "Flor", "Chapéu", "Lua",
    "Cachorro", "Pizza", "Barco", "Violão", "Relógio", "Borboleta", "Tartaruga", "Cobra", "Banana", "Estrela",
    "Coqueiro", "Bola de futebol", "Robô", "Fantasma", "Arco-íris", "Pipa", "Sapato", "Tesoura", "Chave", "Escova de dente",
    "Pinguim", "Girafa", "Caracol", "Nuvem de chuva", "Ponte", "Trem", "Abacaxi", "Coroa", "Livro", "Telefone"];
  GAMES.desenha = {
    id: "desenha",
    title: "Desenha Aí",
    tag: "DESENHO · 3–20",
    min: 3,
    desc: "Uma pessoa desenha a palavra secreta no celular e a roda tenta adivinhar antes do tempo acabar.",
    howTo: "Na sua vez, só você vê a palavra. Desenhe no celular e mostre para a roda, sem letras nem números. Quem adivinhar primeiro ganha 1 ponto, e quem desenhou também. O tempo é de um minuto.",
    defaultOpts: () => ({ tempo: 60 }),
    optionsHtml(o) { return `<span class="sala-label">Tempo para desenhar</span>${chips("tempo", [[45, "45s"], [60, "60s"], [90, "90s"]], o.tempo)}`; },
    start(players, o) { return { phase: "handoff", order: shuffle(players), turn: 0, deck: shuffle(DA_WORDS), di: 0, tempo: o.tempo, shown: false, strokes: [] }; },
    view(st, a) {
      const name = st.order[st.turn % st.order.length];
      const word = st.deck[st.di % st.deck.length];
      if (st.phase === "handoff") {
        if (!st.shown) return passView({ name, idx: st.turn % st.order.length, total: st.order.length, revealed: false, onReveal: () => a.update((s) => { s.shown = true; }) });
        return {
          html: `
            <div class="sala-box sala-reveal" style="min-height:220px;"><span class="sala-label">${esc(name)}, desenhe</span><div class="sala-big">${esc(word)}</div>
              <p class="sala-hint">Nada de letras ou números.</p></div>
            <div class="sala-row" style="margin-bottom:10px;"><button class="btn btn-ghost" data-swap>Outra palavra</button></div>
            <button class="btn btn-primary btn-lg btn-block" data-go>COMEÇAR A DESENHAR ▸</button>`,
          bind(el) {
            el.querySelector("[data-swap]").onclick = () => a.update((s) => { s.di += 1; });
            el.querySelector("[data-go]").onclick = () => a.update((s) => { s.phase = "draw"; s.endAt = Date.now() + s.tempo * 1000; s.strokes = []; });
          },
        };
      }
      if (st.phase === "draw") {
        return {
          html: `
            <div class="sala-row" style="align-items:center;margin-bottom:10px;"><div class="sala-timer" data-t style="font-size:2.4rem;text-align:left;flex:1;">${fmtTime(st.endAt - Date.now())}</div>
              <button class="btn btn-ghost btn-sm" data-clear>Limpar</button></div>
            <canvas data-cv width="600" height="600" style="width:100%;height:auto;border:3px solid #111;touch-action:none;display:block;background:#fff;margin-bottom:12px;"></canvas>
            <button class="btn btn-green btn-lg btn-block" data-got>ALGUÉM ACERTOU! ▸</button>`,
          bind(el) {
            const cv = el.querySelector("[data-cv]");
            drawStrokes(cv, st.strokes);
            let cur = null;
            const pos = (e) => { const r = cv.getBoundingClientRect(); return [Math.round(((e.clientX - r.left) / r.width) * cv.width), Math.round(((e.clientY - r.top) / r.height) * cv.height)]; };
            cv.onpointerdown = (e) => { cv.setPointerCapture(e.pointerId); cur = { c: "#111111", p: [pos(e)] }; st.strokes.push(cur); };
            cv.onpointermove = (e) => { if (!cur) return; cur.p.push(pos(e)); drawStrokes(cv, st.strokes); };
            cv.onpointerup = () => { cur = null; save(); };
            el.querySelector("[data-clear]").onclick = () => { st.strokes = []; drawStrokes(cv, st.strokes); save(); };
            el.querySelector("[data-got]").onclick = () => a.update((s) => { s.phase = "who"; });
            a.every(200, () => {
              const ms = st.endAt - Date.now();
              const t = el.querySelector("[data-t]");
              if (t) t.textContent = fmtTime(ms);
              if (ms <= 0) { a.stopTick(); beep(250, 0.5, 0.25); buzz(400); a.update((s) => { s.phase = "who"; s.timeout = true; }); }
            });
          },
        };
      }
      if (st.phase === "who") {
        return {
          html: `
            <div class="sala-box ${st.timeout ? "red" : "yellow"}"><span class="sala-label">${st.timeout ? "Tempo esgotado!" : "Quem acertou?"}</span>
              <div class="sala-big">${esc(word)}</div></div>
            <div class="sala-chips" style="margin-bottom:14px;">${st.order.filter((n) => n !== name).map((n) => `<button class="sala-chip" data-w="${esc(n)}" style="font-size:1.05rem;padding:12px 14px;">${esc(n)}</button>`).join("")}</div>
            <button class="btn btn-ghost btn-block" data-none>Ninguém acertou</button>`,
          bind(el) {
            const next = (s) => { s.turn += 1; s.di += 1; s.phase = "handoff"; s.shown = false; s.timeout = false; };
            el.querySelectorAll("[data-w]").forEach((b) => { b.onclick = () => a.update((s) => { a.addScore("desenha", b.dataset.w, 1); a.addScore("desenha", name, 1); beep(1100, 0.08); next(s); }); });
            el.querySelector("[data-none]").onclick = () => a.update(next);
          },
        };
      }
      return { html: "", bind() {} };
    },
  };

  // ---------------------------------------------------------------- QUEM CONHECE QUEM?
  const QC_QUESTIONS = [
    "Qual é a comida favorita de {n}?", "Qual é a cor favorita de {n}?", "Qual animal {n} teria de estimação?",
    "Qual é o desenho ou filme favorito de {n}?", "O que {n} mais gosta de fazer no fim de semana?", "Qual sobremesa {n} escolheria?",
    "Qual é o maior medo de {n}?", "Para onde {n} mais quer viajar?", "Qual superpoder {n} escolheria?",
    "Qual é a música que {n} mais canta?", "Qual esporte {n} mais gosta?", "O que {n} pediria numa lanchonete?",
    "Qual é a fruta favorita de {n}?", "O que {n} queria ser quando crescesse?", "Qual é a mania mais engraçada de {n}?",
    "Café da manhã dos sonhos de {n}?", "Qual presente deixaria {n} mais feliz?", "Qual é a matéria ou assunto favorito de {n}?",
    "{n} prefere praia ou campo?", "{n} prefere doce ou salgado?", "{n} prefere acordar cedo ou dormir até tarde?",
    "Qual é o lugar da casa favorito de {n}?", "Qual brincadeira {n} mais gostava de criança?", "Qual programa de TV {n} não perde?",
    "Qual é o prato que {n} cozinha (ou queria cozinhar)?", "Que bicho {n} acha mais fofo?", "Qual é a estação do ano favorita de {n}?",
    "Qual seria o nome do restaurante de {n}?", "Qual comida {n} não come de jeito nenhum?", "Qual é o personagem favorito de {n}?",
  ];
  GAMES.conhece = {
    id: "conhece",
    title: "Quem Conhece Quem?",
    tag: "PERGUNTAS · 3–20",
    min: 3,
    desc: "Perguntas sobre alguém da roda. Todo mundo chuta a resposta e a própria pessoa diz quem acertou.",
    howTo: "Em cada rodada, aparece uma pergunta sobre alguém, como <b>qual é a comida favorita da Ana?</b>. A Ana pensa na resposta, os outros chutam em voz alta e depois ela revela e marca quem acertou. Cada acerto vale 1 ponto.",
    defaultOpts: () => ({}),
    start(players) { return { phase: "q", order: shuffle(players), turn: 0, used: [], q: pick(QC_QUESTIONS), right: [] }; },
    view(st, a) {
      const name = st.order[st.turn % st.order.length];
      const q = st.q.replace("{n}", name);
      if (st.phase === "q") {
        return {
          html: `
            <div class="sala-box ink"><span class="sala-label">Pergunta sobre ${esc(name)}</span><div style="font-size:1.8rem;font-weight:700;line-height:1.15;">${esc(q)}</div></div>
            <p class="sala-hint" style="margin-bottom:12px;">${esc(name)} pensa na resposta. Os outros falam o chute em voz alta, um de cada vez.</p>
            <div class="sala-row" style="margin-bottom:10px;"><button class="btn btn-ghost" data-swap>Outra pergunta</button></div>
            <button class="btn btn-primary btn-lg btn-block" data-go>${esc(name).toUpperCase()} REVELA ▸</button>`,
          bind(el) {
            el.querySelector("[data-swap]").onclick = () => a.update((s) => { const pool = QC_QUESTIONS.filter((x) => !s.used.includes(x) && x !== s.q); s.q = pick(pool.length ? pool : QC_QUESTIONS); });
            el.querySelector("[data-go]").onclick = () => a.update((s) => { s.phase = "mark"; s.right = []; });
          },
        };
      }
      return {
        html: `
          <div class="sala-box yellow"><span class="sala-label">${esc(q)}</span><p style="font-weight:600;">${esc(name)}, toque em quem acertou.</p></div>
          <div class="sala-chips" style="margin-bottom:14px;">${st.order.filter((n) => n !== name).map((n) => `<button class="sala-chip ${st.right.includes(n) ? "on" : ""}" data-r="${esc(n)}" style="font-size:1.05rem;padding:12px 14px;">${esc(n)}</button>`).join("")}</div>
          <button class="btn btn-primary btn-lg btn-block" data-go>${st.right.length ? `CONFIRMAR (${st.right.length}) ▸` : "NINGUÉM ACERTOU ▸"}</button>
          <div class="sala-box" style="margin-top:16px;"><span class="sala-label">Placar</span>${scoreTable("conhece")}</div>`,
        bind(el) {
          el.querySelectorAll("[data-r]").forEach((b) => { b.onclick = () => a.update((s) => { const n = b.dataset.r; s.right = s.right.includes(n) ? s.right.filter((x) => x !== n) : [...s.right, n]; }); });
          el.querySelector("[data-go]").onclick = () => a.update((s) => {
            s.right.forEach((n) => a.addScore("conhece", n, 1));
            if (s.right.length) beep(1000, 0.06);
            s.used.push(s.q); s.turn += 1;
            const pool = QC_QUESTIONS.filter((x) => !s.used.includes(x));
            s.q = pick(pool.length ? pool : QC_QUESTIONS); s.phase = "q";
          });
        },
      };
    },
  };

  // ---------------------------------------------------------------- EU NUNCA (leve)
  const EN_CARDS = [
    "Eu nunca dormi no meio de um filme.", "Eu nunca comi pizza no café da manhã.", "Eu nunca caí da cama.",
    "Eu nunca fingi que estava dormindo para não fazer algo.", "Eu nunca cantei alto no chuveiro.", "Eu nunca andei de avião.",
    "Eu nunca esqueci o nome de alguém logo depois de conhecer.", "Eu nunca tropecei andando na rua.", "Eu nunca chorei vendo desenho.",
    "Eu nunca comi um doce escondido.", "Eu nunca perdi o celular dentro de casa.", "Eu nunca dancei sozinho no quarto.",
    "Eu nunca fiz careta numa foto de família.", "Eu nunca entrei na sala errada.", "Eu nunca vi a neve.",
    "Eu nunca acordei achando que era dia de escola ou trabalho e era feriado.", "Eu nunca queimei uma comida.", "Eu nunca ri numa hora séria.",
    "Eu nunca falei dormindo.", "Eu nunca tomei banho de chuva.", "Eu nunca montei um quebra-cabeça de mais de 500 peças.",
    "Eu nunca subi numa árvore.", "Eu nunca esqueci o aniversário de alguém da família.", "Eu nunca andei de cavalo.",
    "Eu nunca mandei mensagem para a pessoa errada.", "Eu nunca fiquei preso no elevador.", "Eu nunca ganhei um concurso ou sorteio.",
    "Eu nunca vi um filme de terror até o fim.", "Eu nunca comi algo que caiu no chão.", "Eu nunca fiz um bolo sozinho.",
    "Eu nunca acampei.", "Eu nunca dei risada até sair refrigerante pelo nariz.", "Eu nunca me vesti de personagem.",
    "Eu nunca dormi na casa de um amigo.", "Eu nunca joguei videogame até tarde da noite.",
  ];
  GAMES.nunca = {
    id: "nunca",
    title: "Eu Nunca",
    tag: "BRINCADEIRA · 3–20",
    min: 3,
    scoreLabel: "✋",
    desc: "Aparece uma frase \"eu nunca...\". Quem já fez levanta a mão e perde um dedo. Versão leve, para a família toda.",
    howTo: "Cada um começa com <b>5 dedos</b>. Aparece uma frase como <b>eu nunca dormi no meio de um filme</b>. Quem <b>já fez</b> levanta a mão: toque no nome de cada um e conte a história se quiser. Quem já fez perde um dedo. Quem ficar com dedos por último ganha.",
    defaultOpts: () => ({ dedos: 5 }),
    optionsHtml(o) { return `<span class="sala-label">Dedos para cada um</span>${chips("dedos", [[3, "3"], [5, "5"], [10, "10"]], o.dedos)}`; },
    start(players, o) {
      const lives = {}; players.forEach((p) => { lives[p] = o.dedos; });
      return { phase: "card", order: players.slice(), lives, deck: shuffle(EN_CARDS), di: 0, did: [], dedos: o.dedos };
    },
    view(st, a) {
      const alive = st.order.filter((n) => st.lives[n] > 0);
      const hands = (n) => "✋".repeat(Math.min(5, st.lives[n])) + (st.lives[n] > 5 ? `+${st.lives[n] - 5}` : "");
      if (st.phase === "card" && alive.length > 1) {
        const card = st.deck[st.di % st.deck.length];
        return {
          html: `
            <div class="sala-box yellow sala-reveal" style="min-height:200px;"><div style="font-size:1.9rem;font-weight:700;line-height:1.15;">${esc(card)}</div></div>
            <div class="sala-box"><span class="sala-label">Quem já fez? Toque no nome</span>
              <div class="sala-players">${alive.map((n) => `<button class="sala-player" data-d="${esc(n)}" style="cursor:pointer;${st.did.includes(n) ? "background:var(--ink);color:#fff;" : ""}"><span>${esc(n)}</span><span>${st.did.includes(n) ? "JÁ FIZ" : hands(n)}</span></button>`).join("")}</div></div>
            <button class="btn btn-primary btn-lg btn-block" data-go>PRÓXIMA FRASE ▸</button>`,
          bind(el) {
            el.querySelectorAll("[data-d]").forEach((b) => { b.onclick = () => a.update((s) => { const n = b.dataset.d; s.did = s.did.includes(n) ? s.did.filter((x) => x !== n) : [...s.did, n]; }); });
            el.querySelector("[data-go]").onclick = () => a.update((s) => {
              s.did.forEach((n) => { s.lives[n] = Math.max(0, s.lives[n] - 1); });
              if (s.did.length) beep(500, 0.06);
              s.did = []; s.di += 1;
              if (s.order.filter((n) => s.lives[n] > 0).length <= 1) s.phase = "end";
            });
          },
        };
      }
      if (!st.scored) {
        st.scored = true;
        const best = Math.max(...st.order.map((n) => st.lives[n]));
        st.order.filter((n) => st.lives[n] === best).forEach((n) => a.addScore("nunca", n, 1));
      }
      const best = Math.max(...st.order.map((n) => st.lives[n]));
      const winners = st.order.filter((n) => st.lives[n] === best);
      return {
        html: `
          <div class="sala-box ink"><span class="sala-label">${best > 0 ? "Quem sobrou com dedos" : "Todo mundo já fez de tudo"}</span><div class="sala-big">${winners.map(esc).join(" e ")}</div></div>
          <div class="sala-box"><span class="sala-label">Vitórias</span>${scoreTable("nunca", "vit.")}</div>
          <button class="btn btn-primary btn-lg btn-block" data-again>JOGAR DE NOVO ▸</button>`,
        bind(el) { el.querySelector("[data-again]").onclick = () => a.set(GAMES.nunca.start(S.players.slice(), S.cur.opts)); },
      };
    },
  };

  // ================================================================= API pública
  const ORDER = ["impostor", "artista", "batata", "mimica", "provavel", "ito", "sintonia", "verdade", "testa", "desenha", "conhece", "nunca"];

  window.Sala = {
    games: ORDER.map((id) => GAMES[id]),
    hasCurrent: () => Boolean(S.cur),
    currentTitle: () => (S.cur && GAMES[S.cur.gameId] ? GAMES[S.cur.gameId].title : null),
    cardsHtml() {
      return ORDER.map((id) => {
        const g = GAMES[id];
        return `
          <article class="game-card local-card cyber-panel">
            <div>
              <span class="game-card-tag">${esc(g.tag)}</span>
              <h3>${esc(g.title)}</h3>
              <p class="text-muted">${esc(g.desc)}</p>
            </div>
            <button class="btn btn-yellow btn-block" data-sala-open="${id}">JOGAR NA SALA ▸</button>
          </article>`;
      }).join("");
    },
    bindCards(container, openFn) {
      container.querySelectorAll("[data-sala-open]").forEach((b) => {
        b.onclick = () => openFn(b.dataset.salaOpen);
      });
    },
    open(el, gameId, exitFn) {
      mount(el, exitFn);
      if (gameId && (!S.cur || S.cur.gameId !== gameId)) S.cur = { gameId, state: null, opts: null };
      render();
    },
    resume(el, exitFn) { mount(el, exitFn); render(); },
    leave() { stopTick(); root = null; },
    // usado pelos testes
    _games: GAMES,
    _state: S,
    _pts: sintoniaPts,
  };
})();
