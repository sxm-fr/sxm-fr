// 7-phase reversed Living Identity timeline orchestrator (Empty Grid -> Final Settlement)

function clamp01(v) {
  return Math.max(0, Math.min(1, v));
}

function easeOutCubic(x) {
  const t = clamp01(x);
  return 1 - Math.pow(1 - t, 3);
}

function phaseWindow(t, start, end) {
  return clamp01((t - start) / (end - start));
}

function revealTextByCharacters(el, fullText, progress) {
  if (progress <= 0) {
    el.style.opacity = "0";
    el.textContent = "";
    return;
  }
  el.style.opacity = String(Math.min(1, progress * 2.2));
  const count = Math.round(easeOutCubic(progress) * fullText.length);
  el.textContent = fullText.slice(0, count);
}

export function createAnimationController({
  hud,
  portraitCanvas,
  portraitParticles,
  renderPortrait,
  nameCanvas,
  nameCells,
  renderName,
  dom,
}) {
  const TOTAL_DURATION_MS = 4400;
  let startTime = null;
  let rafId = null;

  const originalTexts = {
    greeting: dom.greeting.textContent,
    stack: dom.stack.textContent,
    sub: dom.sub.textContent,
  };

  function applyStateAtProgress(t, elapsedSec) {
    // PHASE 1 (0.00 - 0.08): Empty grid; subtle header emerges at end of phase 1
    const headerAlpha = easeOutCubic(phaseWindow(t, 0.04, 0.14));
    dom.header.style.opacity = headerAlpha.toFixed(3);

    // PHASE 2 (0.08 - 0.30): Circular HUD construction & restrained amber ambient glow
    const hudProg = phaseWindow(t, 0.08, 0.32);
    const idleSec = t > 0.32 ? elapsedSec - (TOTAL_DURATION_MS * 0.32) / 1000 : 0;
    hud.update(hudProg, Math.max(0, idleSec));

    const ambientAlpha = easeOutCubic(phaseWindow(t, 0.14, 0.42));
    const idleBreath = t >= 1 ? 0.92 + 0.08 * Math.sin(elapsedSec * 1.1) : 1;
    dom.ambient.style.opacity = (ambientAlpha * idleBreath).toFixed(3);

    // PHASE 3 & 4 (0.22 - 0.64): Horizontal amber scanning beam + progressive particle reconstruction
    const scanProg = phaseWindow(t, 0.22, 0.62);
    const scanNorm = easeOutCubic(scanProg);
    const beamFadeIn = phaseWindow(t, 0.22, 0.27);
    const beamFadeOut = 1 - phaseWindow(t, 0.60, 0.67);
    const beamOpacity = Math.min(beamFadeIn, beamFadeOut);

    dom.scanBeam.style.opacity = beamOpacity.toFixed(3);
    dom.scanBeam.style.top = `${(12 + scanNorm * 76).toFixed(2)}%`;

    const settledAlpha = phaseWindow(t, 0.62, 0.72);
    renderPortrait(portraitCanvas, portraitParticles, scanNorm * 1.12, settledAlpha);

    // PHASE 5 (0.48 - 0.82): Strict 5-step typography reveal (no sliding)
    revealTextByCharacters(dom.greeting, originalTexts.greeting, phaseWindow(t, 0.48, 0.58));

    const row0Prog = easeOutCubic(phaseWindow(t, 0.54, 0.68));
    const row1Prog = easeOutCubic(phaseWindow(t, 0.60, 0.74));
    renderName(nameCanvas, nameCells, row0Prog, row1Prog);

    revealTextByCharacters(dom.stack, originalTexts.stack, phaseWindow(t, 0.68, 0.77));
    revealTextByCharacters(dom.sub, originalTexts.sub, phaseWindow(t, 0.73, 0.82));

    // PHASE 6 (0.78 - 0.95): Horizontal divider + 4 stats groups + amber separators + brand mark
    const divProg = easeOutCubic(phaseWindow(t, 0.78, 0.88));
    dom.divider.style.transform = `scaleX(${divProg.toFixed(3)})`;

    dom.statGroups.forEach((el, idx) => {
      const s = 0.81 + idx * 0.03;
      const p = easeOutCubic(phaseWindow(t, s, s + 0.08));
      el.style.opacity = p.toFixed(3);
    });

    dom.statDots.forEach((el, idx) => {
      const s = 0.84 + idx * 0.025;
      el.style.opacity = easeOutCubic(phaseWindow(t, s, s + 0.06)).toFixed(3);
    });

    dom.brandMark.style.opacity = easeOutCubic(phaseWindow(t, 0.88, 0.96)).toFixed(3);
  }

  function tick(now) {
    if (startTime === null) startTime = now;
    const elapsedMs = now - startTime;
    const t = Math.min(1, elapsedMs / TOTAL_DURATION_MS);
    applyStateAtProgress(t, elapsedMs / 1000);
    rafId = requestAnimationFrame(tick);
  }

  function start() {
    if (rafId) cancelAnimationFrame(rafId);
    startTime = null;
    applyStateAtProgress(0, 0);
    rafId = requestAnimationFrame(tick);
  }

  function seekToProgress(t) {
    if (rafId) cancelAnimationFrame(rafId);
    rafId = null;
    applyStateAtProgress(clamp01(t), (clamp01(t) * TOTAL_DURATION_MS) / 1000);
  }

  return { start, seekToProgress };
}
