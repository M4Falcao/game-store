/**
 * MANGUE // Tabletop Audio Synthesizer & Dramatic Card/Stage Animations
 * Pure Web Audio API + CSS 3D Card Flips (zero external audio files)
 */
(function () {
  const STORAGE_MUTED = "mangue_sfx_muted";
  let ctx = null;
  let muted = localStorage.getItem(STORAGE_MUTED) === "1";
  let lastTickAt = 0;
  let activeOverlay = null;
  let activeOverlayTimer = null;

  function ensureContext() {
    if (muted) return null;
    if (!ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return null;
      ctx = new AudioCtx();
    }
    if (ctx.state === "suspended") {
      ctx.resume().catch(() => {});
    }
    return ctx;
  }

  function tone({
    freq = 440,
    endFreq = null,
    type = "triangle",
    duration = 0.1,
    volume = 0.14,
    delay = 0,
  }) {
    const audio = ensureContext();
    if (!audio) return;
    const now = audio.currentTime + delay;
    const osc = audio.createOscillator();
    const gain = audio.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (endFreq !== null) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), now + duration);
    }

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(volume, now + Math.min(0.012, duration * 0.25));
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    osc.connect(gain);
    gain.connect(audio.destination);
    osc.start(now);
    osc.stop(now + duration + 0.03);
  }

  function noiseBurst({
    duration = 0.06,
    volume = 0.09,
    filterType = "highpass",
    freq = 1200,
    delay = 0,
  }) {
    const audio = ensureContext();
    if (!audio) return;
    const sampleRate = audio.sampleRate;
    const length = Math.max(1, Math.floor(sampleRate * duration));
    const buffer = audio.createBuffer(1, length, sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) {
      data[i] = (Math.random() * 2 - 1) * (1 - i / length);
    }

    const src = audio.createBufferSource();
    src.buffer = buffer;

    const filter = audio.createBiquadFilter();
    filter.type = filterType;
    filter.frequency.value = freq;

    const gain = audio.createGain();
    const now = audio.currentTime + delay;
    gain.gain.setValueAtTime(volume, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(audio.destination);
    src.start(now);
  }

  function reducedMotion() {
    return false;
  }

  function escapeText(str) {
    return String(str ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function clearActiveOverlay() {
    if (activeOverlayTimer) {
      clearTimeout(activeOverlayTimer);
      activeOverlayTimer = null;
    }
    if (activeOverlay) {
      activeOverlay.remove();
      activeOverlay = null;
    }
  }

  const FX = {
    isMuted() {
      return muted;
    },

    setMuted(val) {
      muted = Boolean(val);
      localStorage.setItem(STORAGE_MUTED, muted ? "1" : "0");
      this._syncToggleButton();
      if (muted) this.stopTensionMusic();
      else this.click();
    },

    toggleMute() {
      this.setMuted(!muted);
    },

    _syncToggleButton() {
      const btn = document.getElementById("btn-toggle-sfx");
      if (!btn) return;
      btn.textContent = muted ? "🔇" : "🔊";
      btn.title = muted ? "Ativar sons" : "Silenciar sons";
      btn.setAttribute("aria-pressed", muted ? "true" : "false");
    },

    // --- PROCEDURAL TABLETOP SOUNDS ---

    // Crisp tactile button click
    click() {
      tone({ freq: 540, endFreq: 250, type: "triangle", duration: 0.045, volume: 0.1 });
    },

    // Pulling a card off a physical deck (paper slide + crisp snap)
    deal() {
      noiseBurst({ duration: 0.09, volume: 0.11, filterType: "bandpass", freq: 1800 });
      tone({ freq: 240, endFreq: 520, type: "triangle", duration: 0.06, volume: 0.09, delay: 0.03 });
      noiseBurst({ duration: 0.04, volume: 0.09, filterType: "highpass", freq: 2600, delay: 0.07 });
    },

    // Flipping a card over
    cardFlip() {
      noiseBurst({ duration: 0.06, volume: 0.1, filterType: "highpass", freq: 1500 });
      tone({ freq: 330, endFreq: 690, type: "sine", duration: 0.075, volume: 0.1, delay: 0.015 });
    },

    // Swoosh (theme change / card fly)
    swoosh() {
      noiseBurst({ duration: 0.14, volume: 0.1, filterType: "bandpass", freq: 950 });
      tone({ freq: 280, endFreq: 620, type: "sine", duration: 0.11, volume: 0.08 });
    },

    // Wooden board-game piece placement
    place() {
      tone({ freq: 390, endFreq: 560, type: "triangle", duration: 0.075, volume: 0.13 });
      tone({ freq: 180, endFreq: 120, type: "sine", duration: 0.05, volume: 0.09 });
    },

    // Heavy card slam / dramatic impact on table
    impact() {
      tone({ freq: 145, endFreq: 48, type: "sine", duration: 0.16, volume: 0.22 });
      noiseBurst({ duration: 0.07, volume: 0.12, filterType: "lowpass", freq: 650 });
    },

    // Short suspenseful drumroll buildup (~300ms)
    drumroll() {
      const steps = [0, 0.065, 0.13, 0.19, 0.245, 0.295];
      steps.forEach((d, idx) => {
        noiseBurst({ duration: 0.035, volume: 0.055 + idx * 0.01, filterType: "bandpass", freq: 900 + idx * 140, delay: d });
        tone({ freq: 220 + idx * 35, type: "triangle", duration: 0.04, volume: 0.06 + idx * 0.008, delay: d });
      });
    },

    // Mechanical wheel ratchet tick (throttled for Sintonia dial)
    tick() {
      const now = performance.now();
      if (now - lastTickAt < 42) return;
      lastTickAt = now;
      tone({ freq: 920, endFreq: 420, type: "square", duration: 0.018, volume: 0.045 });
    },

    // Vote / stamp confirmation
    vote() {
      tone({ freq: 392, type: "triangle", duration: 0.07, volume: 0.12 });
      tone({ freq: 523.25, type: "triangle", duration: 0.1, volume: 0.13, delay: 0.065 });
    },

    // Gentle inviting chime when it becomes your turn
    turn() {
      tone({ freq: 587.33, type: "sine", duration: 0.11, volume: 0.14 });
      tone({ freq: 880, type: "sine", duration: 0.19, volume: 0.15, delay: 0.09 });
    },

    // Crystalline freeze shimmer (Flip 7 Freeze)
    freeze() {
      [1046.5, 1318.5, 1567.98, 2093].forEach((f, idx) => {
        tone({ freq: f, type: "sine", duration: 0.16, volume: 0.09, delay: idx * 0.045 });
      });
    },

    // Shield / 2nd Chance power-up
    shield() {
      tone({ freq: 440, endFreq: 659.25, type: "triangle", duration: 0.12, volume: 0.13 });
      tone({ freq: 659.25, endFreq: 987.77, type: "sine", duration: 0.18, volume: 0.13, delay: 0.08 });
    },

    // Positive reveal / mission success / points scored
    revealOk() {
      tone({ freq: 523.25, type: "triangle", duration: 0.12, volume: 0.14 });
      tone({ freq: 659.25, type: "triangle", duration: 0.14, volume: 0.14, delay: 0.075 });
      tone({ freq: 783.99, type: "triangle", duration: 0.22, volume: 0.15, delay: 0.15 });
    },

    // Dramatic bust / sabotage / wrong order boom
    bustBoom() {
      tone({ freq: 140, endFreq: 42, type: "sine", duration: 0.34, volume: 0.24 });
      tone({ freq: 215, endFreq: 98, type: "sawtooth", duration: 0.28, volume: 0.12, delay: 0.02 });
      tone({ freq: 155, endFreq: 78, type: "sawtooth", duration: 0.32, volume: 0.11, delay: 0.15 });
      noiseBurst({ duration: 0.18, volume: 0.14, filterType: "lowpass", freq: 520 });
    },

    // Standard error buzz
    revealErr() {
      this.bustBoom();
    },

    // Big victory fanfare
    victory() {
      const notes = [523.25, 659.25, 783.99, 1046.5];
      notes.forEach((f, idx) => {
        tone({
          freq: f,
          type: "triangle",
          duration: idx === notes.length - 1 ? 0.42 : 0.12,
          volume: 0.16,
          delay: idx * 0.085,
        });
      });
      tone({ freq: 783.99, type: "sine", duration: 0.36, volume: 0.1, delay: 0.255 });
    },

    // Defeat descending notes
    defeat() {
      const notes = [349.23, 329.63, 293.66, 207.65];
      notes.forEach((f, idx) => {
        tone({
          freq: f,
          type: "triangle",
          duration: idx === notes.length - 1 ? 0.44 : 0.14,
          volume: 0.14,
          delay: idx * 0.13,
        });
      });
    },

    // --- SOUNDBOARD & TABLETOP EXTRAS ---

    // 🥁 Ba Dum Tss
    badumtss() {
      tone({ freq: 130, endFreq: 55, type: "sine", duration: 0.14, volume: 0.22, delay: 0 });
      tone({ freq: 175, endFreq: 70, type: "triangle", duration: 0.13, volume: 0.18, delay: 0.16 });
      noiseBurst({ duration: 0.34, volume: 0.12, filterType: "highpass", freq: 3200, delay: 0.32 });
    },

    // 🚨 Bluff / Suspicion siren
    bluffAlert() {
      [0, 0.24].forEach((d) => {
        tone({ freq: 620, endFreq: 980, type: "sawtooth", duration: 0.11, volume: 0.11, delay: d });
        tone({ freq: 980, endFreq: 620, type: "sawtooth", duration: 0.11, volume: 0.11, delay: d + 0.11 });
      });
    },

    // 🎺 Sad Trombone (wah-wah-waaah)
    sadTrombone() {
      tone({ freq: 311.13, endFreq: 295, type: "sawtooth", duration: 0.22, volume: 0.1, delay: 0 });
      tone({ freq: 293.66, endFreq: 280, type: "sawtooth", duration: 0.22, volume: 0.1, delay: 0.24 });
      tone({ freq: 277.18, endFreq: 264, type: "sawtooth", duration: 0.22, volume: 0.1, delay: 0.48 });
      tone({ freq: 261.63, endFreq: 232, type: "sawtooth", duration: 0.52, volume: 0.11, delay: 0.72 });
    },

    // 👏 Applause burst
    applause() {
      for (let i = 0; i < 12; i++) {
        noiseBurst({
          duration: 0.05,
          volume: 0.065 + (i % 3) * 0.015,
          filterType: "bandpass",
          freq: 1400 + (i % 4) * 350,
          delay: i * 0.065 + Math.random() * 0.02,
        });
      }
    },

    // ⏱ Suspense build
    suspense() {
      [0, 0.15, 0.3, 0.44, 0.56, 0.67, 0.77].forEach((d, idx) => {
        tone({ freq: 110 + idx * 14, endFreq: 75, type: "sine", duration: 0.1, volume: 0.18, delay: d });
      });
    },

    // 🎲 Wooden dice rattle + tumble
    diceRoll() {
      [0, 0.055, 0.11, 0.175, 0.24, 0.32].forEach((d, idx) => {
        tone({
          freq: 380 + ((idx * 137) % 360),
          endFreq: 180,
          type: "triangle",
          duration: 0.04,
          volume: 0.11,
          delay: d,
        });
        noiseBurst({ duration: 0.025, volume: 0.06, filterType: "bandpass", freq: 1700, delay: d });
      });
    },

    // 🪙 Metallic coin flip ping
    coinFlip() {
      tone({ freq: 1760, endFreq: 2637, type: "sine", duration: 0.28, volume: 0.11, delay: 0 });
      tone({ freq: 2349, endFreq: 1975, type: "sine", duration: 0.22, volume: 0.09, delay: 0.12 });
    },

    // 🕳️ Trapdoor open + falling whistle + deep pit boom (Acerte ou Caia!)
    trapdoorFall() {
      // Mechanical trapdoor latch click
      noiseBurst({ duration: 0.05, volume: 0.14, filterType: "bandpass", freq: 1100, delay: 0 });
      // Descending fall whistle
      tone({ freq: 740, endFreq: 110, type: "sine", duration: 0.55, volume: 0.15, delay: 0.04 });
      tone({ freq: 520, endFreq: 85, type: "triangle", duration: 0.52, volume: 0.1, delay: 0.06 });
      // Deep pit impact boom
      tone({ freq: 120, endFreq: 38, type: "sine", duration: 0.35, volume: 0.24, delay: 0.56 });
      noiseBurst({ duration: 0.2, volume: 0.15, filterType: "lowpass", freq: 480, delay: 0.56 });
    },

    // 🎵 Accelerating TV quiz tension music loop (progress: 0.0 -> 1.0)
    _tensionTimer: null,
    _tensionStep: 0,
    _tensionActive: false,

    stopTensionMusic() {
      this._tensionActive = false;
      if (this._tensionTimer) {
        clearTimeout(this._tensionTimer);
        this._tensionTimer = null;
      }
    },

    startTensionMusic(getProgressFn) {
      this.stopTensionMusic();
      this._tensionActive = true;
      this._tensionStep = 0;

      // Tense minor bass ostinato (A2, A2, C3, E2, A2, G2, E2, G2)
      const bassPattern = [110.0, 110.0, 130.81, 82.41, 110.0, 98.0, 82.41, 98.0];
      const highPulse = [440.0, 523.25, 493.88, 659.25];

      const scheduleNext = () => {
        if (!this._tensionActive) return;
        let progress = 0;
        try {
          progress = Math.max(0, Math.min(1, Number(getProgressFn ? getProgressFn() : 0) || 0));
        } catch (_) {
          progress = 0;
        }

        if (!muted) {
          const step = this._tensionStep;
          // Pitch rises slightly in the final stretch for extra adrenaline
          const pitchMult = progress > 0.8 ? 1.122 : progress > 0.55 ? 1.059 : 1.0;
          const bassFreq = bassPattern[step % bassPattern.length] * pitchMult;

          // Deep synth bass pulse
          tone({
            freq: bassFreq,
            endFreq: bassFreq * 0.96,
            type: "triangle",
            duration: 0.13,
            volume: 0.095 + progress * 0.045,
          });

          // Heartbeat kick on beats 0 and 4 (and every 2 beats when urgent)
          const kickDiv = progress > 0.65 ? 2 : 4;
          if (step % kickDiv === 0) {
            tone({
              freq: 105,
              endFreq: 44,
              type: "sine",
              duration: 0.11,
              volume: 0.12 + progress * 0.05,
            });
          }

          // Crisp rhythmic hi-hat / clock tick as tension climbs
          if (progress > 0.25 || step % 2 === 1) {
            noiseBurst({
              duration: 0.022,
              volume: 0.025 + progress * 0.045,
              filterType: "highpass",
              freq: 3600,
            });
          }

          // Urgent synth staccato accent in the final 35%
          if (progress > 0.65 && step % 2 === 0) {
            const hiFreq = highPulse[(step >> 1) % highPulse.length] * pitchMult;
            tone({
              freq: hiFreq,
              type: "sine",
              duration: 0.06,
              volume: 0.045 + (progress - 0.65) * 0.08,
            });
          }
        }

        this._tensionStep += 1;
        // Accelerates smoothly from 340ms/step (~88 BPM) down to 135ms/step (~222 BPM)
        const nextMs = Math.round(340 - progress * progress * 205);
        this._tensionTimer = setTimeout(scheduleNext, Math.max(125, nextMs));
      };

      scheduleNext();
    },

    playSoundboard(soundId, senderName = "", senderAvatar = "") {
      const map = {
        badumtss: { fn: "badumtss", label: "🥁 Ba Dum Tss!" },
        bluff: { fn: "bluffAlert", label: "🚨 ALERTA DE BLEFE!" },
        trombone: { fn: "sadTrombone", label: "🎺 Que pena..." },
        applause: { fn: "applause", label: "👏 Aplausos!" },
        suspense: { fn: "suspense", label: "⏱ Suspense..." },
        victory: { fn: "victory", label: "🏆 Fanfarra!" },
      };
      const entry = map[soundId];
      if (!entry) return;
      if (typeof this[entry.fn] === "function") this[entry.fn]();
      this.spawnReaction(entry.label, senderName, senderAvatar, true);
    },

    // Floating Neobrutalist Reaction Sticker (great on TV & phones!)
    spawnReaction(emoji, senderName = "", senderAvatar = "", isPill = false) {
      let layer = document.getElementById("fx-reactions-layer");
      if (!layer) {
        layer = document.createElement("div");
        layer.id = "fx-reactions-layer";
        layer.className = "fx-reactions-layer";
        document.body.appendChild(layer);
      }
      const el = document.createElement("div");
      el.className = `fx-reaction-bubble ${isPill ? "is-pill" : ""}`;
      el.style.right = `${14 + Math.random() * 56}px`;
      el.innerHTML = `
        <span class="fx-reaction-emoji">${escapeText(emoji)}</span>
        ${senderName ? `<span class="fx-reaction-sender mono">${escapeText(senderAvatar)} ${escapeText(senderName)}</span>` : ""}
      `;
      layer.appendChild(el);
      setTimeout(() => el.remove(), 2500);
    },

    // --- VISUAL FEEDBACK & DRAMATIC STAGE OVERLAYS ---

    shake(el) {
      if (!el) return;
      el.classList.remove("fx-shake");
      void el.offsetWidth;
      el.classList.add("fx-shake");
    },

    pop(el) {
      if (!el) return;
      el.classList.remove("fx-pop");
      void el.offsetWidth;
      el.classList.add("fx-pop");
    },

    // Quick rim vignette flash across the viewport
    screenFlash(toneName = "yellow") {
      if (reducedMotion()) return;
      const el = document.createElement("div");
      el.className = `fx-screen-flash fx-flash-${toneName}`;
      document.body.appendChild(el);
      setTimeout(() => el.remove(), 560);
    },

    // Dramatic 3D Deck-Pull → Flip Card Reveal right on the table!
    // Stays revealed until the user clicks/taps anywhere (or a new card is drawn).
    showCardReveal({
      eyebrow = "CARTA",
      value = "?",
      subtitle = "",
      tone = "yellow", // yellow | cyan | green | pink | red | purple
      suspenseMs = 620,
      onFlipSound = "revealOk",
      confetti = false,
      flash = null,
    }) {
      clearActiveOverlay();

      this.deal();
      const effectiveSuspense = Math.max(560, suspenseMs);

      const backdrop = document.createElement("div");
      backdrop.className = "fx-stage-overlay";
      backdrop.title = "Toque em qualquer lugar para continuar";
      backdrop.innerHTML = `
        <div class="fx-card-scene">
          <div class="fx-card-3d" data-tone="${escapeText(tone)}">
            <div class="fx-card-face fx-card-back">
              <div class="fx-card-back-inner">
                <span class="fx-card-back-logo">✦ MANGUE ✦</span>
                <span class="fx-card-back-sub mono">${escapeText(eyebrow)}</span>
              </div>
            </div>
            <div class="fx-card-face fx-card-front fx-tone-${escapeText(tone)}">
              <span class="fx-card-front-eyebrow mono">${escapeText(eyebrow)}</span>
              <div class="fx-card-front-val">${escapeText(value)}</div>
              ${subtitle ? `<div class="fx-card-front-sub">${escapeText(subtitle)}</div>` : ""}
              <span class="fx-card-tap-hint mono">TOQUE PARA CONTINUAR</span>
            </div>
          </div>
        </div>
      `;

      let canDismiss = false;
      const dismiss = () => {
        if (!canDismiss || activeOverlay !== backdrop) return;
        backdrop.classList.add("is-leaving");
        document.removeEventListener("keydown", onKey);
        setTimeout(() => {
          if (activeOverlay === backdrop) clearActiveOverlay();
        }, 220);
      };
      const onKey = (ev) => {
        if (ev.key === "Escape" || ev.key === " " || ev.key === "Enter") {
          dismiss();
        }
      };

      backdrop.addEventListener("pointerdown", dismiss);
      document.addEventListener("keydown", onKey);
      document.body.appendChild(backdrop);
      activeOverlay = backdrop;

      const card3d = backdrop.querySelector(".fx-card-3d");

      // Phase 2: Slower 3D Flip face-up with synchronized sound + optional flash/confetti!
      activeOverlayTimer = setTimeout(() => {
        if (activeOverlay !== backdrop) return;
        card3d.classList.add("is-flipped");
        this.cardFlip();
        if (onFlipSound && typeof this[onFlipSound] === "function") {
          setTimeout(() => {
            if (activeOverlay === backdrop || !activeOverlay) this[onFlipSound]();
          }, 180);
        }
        if (flash) this.screenFlash(flash);
        if (confetti) this.confetti(48);
        if (tone === "red") {
          setTimeout(() => this.shake(card3d), 240);
        }
        // Enable tap-to-close right after flip reveals the value
        setTimeout(() => {
          canDismiss = true;
        }, 260);
      }, effectiveSuspense);
    },

    // Punchy comic/tabletop stamp callout
    showSplash({
      icon = "⚡",
      title = "",
      subtitle = "",
      tone = "yellow",
      holdMs = 1100,
      sound = null,
      confetti = false,
      flash = null,
    }) {
      clearActiveOverlay();
      if (sound && typeof this[sound] === "function") this[sound]();
      if (flash) this.screenFlash(flash);
      if (confetti) this.confetti(42);
      if (reducedMotion()) return;

      const backdrop = document.createElement("div");
      backdrop.className = "fx-stage-overlay fx-splash-overlay";
      backdrop.innerHTML = `
        <div class="fx-splash-card fx-tone-${escapeText(tone)}">
          <div class="fx-splash-icon">${escapeText(icon)}</div>
          <div class="fx-splash-title">${escapeText(title)}</div>
          ${subtitle ? `<div class="fx-splash-sub">${escapeText(subtitle)}</div>` : ""}
        </div>
      `;
      backdrop.addEventListener("pointerdown", () => clearActiveOverlay());
      document.body.appendChild(backdrop);
      activeOverlay = backdrop;

      activeOverlayTimer = setTimeout(() => {
        if (activeOverlay !== backdrop) return;
        backdrop.classList.add("is-leaving");
        setTimeout(() => {
          if (activeOverlay === backdrop) clearActiveOverlay();
        }, 200);
      }, holdMs);
    },

    // Neobrutalist confetti burst
    confetti(count = 38) {
      if (reducedMotion()) return;
      const colors = ["#ffd23f", "#ff4d8d", "#3b82f6", "#2ceaa3", "#a78bfa", "#ff9f1c"];
      const layer = document.createElement("div");
      layer.className = "fx-confetti-layer";
      for (let i = 0; i < count; i++) {
        const piece = document.createElement("span");
        piece.className = "fx-confetti-piece";
        const size = 8 + Math.random() * 9;
        piece.style.width = `${size}px`;
        piece.style.height = `${size * (Math.random() > 0.4 ? 1 : 0.55)}px`;
        piece.style.left = `${3 + Math.random() * 94}%`;
        piece.style.background = colors[i % colors.length];
        piece.style.animationDuration = `${0.95 + Math.random() * 0.9}s`;
        piece.style.animationDelay = `${Math.random() * 0.24}s`;
        piece.style.setProperty("--fx-drift", `${(Math.random() - 0.5) * 180}px`);
        piece.style.setProperty(
          "--fx-rot",
          `${(Math.random() > 0.5 ? 1 : -1) * (240 + Math.random() * 380)}deg`
        );
        layer.appendChild(piece);
      }
      document.body.appendChild(layer);
      setTimeout(() => layer.remove(), 2200);
    },
  };

  window.MangueFX = FX;

  // Unlock AudioContext on first interaction & play tactile click/flip on controls
  document.addEventListener(
    "pointerdown",
    (e) => {
      ensureContext();
      const secretCard = e.target.closest(".secret-card");
      if (secretCard) {
        FX.cardFlip();
        FX.pop(secretCard);
        return;
      }
      const btn = e.target.closest(".btn, .pool-pill");
      if (btn && !btn.disabled && btn.id !== "btn-toggle-sfx") {
        FX.click();
      }
    },
    { passive: true }
  );

  document.addEventListener("DOMContentLoaded", () => {
    FX._syncToggleButton();
    const toggleBtn = document.getElementById("btn-toggle-sfx");
    if (toggleBtn) {
      toggleBtn.addEventListener("click", () => FX.toggleMute());
    }
  });
})();
