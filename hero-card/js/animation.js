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
  vectorPortrait,
  nameCanvas,
  nameCells,
  renderName,
  dom,
}) {
  // Circle speed set to 0.50x (HUD construction takes 2640ms across 0.14..0.58 of a 6000ms cycle).
  // Name + photo animations start strictly after all static texts finish loading.
  const TOTAL_DURATION_MS = 6000;
  let startTime = null;
  let rafId = null;

  const originalTexts = {
    greeting: dom.greeting.textContent,
    stack: dom.stack.textContent,
    sub: dom.sub.textContent,
  };

  function applyStateAtProgress(t, elapsedSec, settledAngleDeg = null) {
    // Bottom statistics (CONTRIBUTIONS, STARS, REPOSITORIES) remain static from initial load onwards
    dom.divider.style.transform = "scaleX(1)";
    dom.statGroups.forEach((el) => {
      el.style.opacity = "1";
    });
    dom.statDots.forEach((el) => {
      el.style.opacity = "1";
    });

    // PHASE 1 (0.00 - 0.14): Static texts load clearly first while name & photo stay hidden
    const headerAlpha = easeOutCubic(phaseWindow(t, 0.0, 0.07));
    dom.header.style.opacity = headerAlpha.toFixed(3);
    revealTextByCharacters(dom.greeting, originalTexts.greeting, phaseWindow(t, 0.01, 0.08));
    revealTextByCharacters(dom.stack, originalTexts.stack, phaseWindow(t, 0.04, 0.11));
    revealTextByCharacters(dom.sub, originalTexts.sub, phaseWindow(t, 0.07, 0.14));

    // PHASE 2 (0.14 - 0.58): Circular HUD construction & continuous smooth orbital rotation
    const hudProg = phaseWindow(t, 0.14, 0.58);
    const idleSec = Math.max(0, elapsedSec - (TOTAL_DURATION_MS * 0.36) / 1000);
    hud.update(hudProg, idleSec, settledAngleDeg);

    const ambientAlpha = easeOutCubic(phaseWindow(t, 0.16, 0.56));
    dom.ambient.style.opacity = ambientAlpha.toFixed(3);

    // PHASE 3 & 4 (0.34 - 0.80): Photo scanning beam + progressive SVG vector portrait reveal
    const scanProg = phaseWindow(t, 0.34, 0.78);
    const scanNorm = easeOutCubic(scanProg);
    const beamFadeIn = phaseWindow(t, 0.34, 0.39);
    const beamFadeOut = 1 - phaseWindow(t, 0.74, 0.81);
    const beamOpacity = Math.min(beamFadeIn, beamFadeOut);
    const beamTopPct = 12 + scanNorm * 76;

    dom.scanBeam.style.opacity = beamOpacity.toFixed(3);
    dom.scanBeam.style.top = `${beamTopPct.toFixed(2)}%`;

    const settledAlpha = phaseWindow(t, 0.76, 0.86);
    vectorPortrait.update(beamTopPct, scanProg, settledAlpha);

    // PHASE 5 (0.52 - 0.92): Dot-matrix name animation (starts after static texts have loaded)
    const row0Prog = easeOutCubic(phaseWindow(t, 0.52, 0.76));
    const row1Prog = easeOutCubic(phaseWindow(t, 0.64, 0.90));
    renderName(nameCanvas, nameCells, row0Prog, row1Prog);
  }

  let settledStaticApplied = false;

  function tick(now) {
    if (startTime === null) startTime = now;
    const elapsedMs = now - startTime;
    const elapsedSec = elapsedMs / 1000;

    if (elapsedMs < TOTAL_DURATION_MS) {
      const t = elapsedMs / TOTAL_DURATION_MS;
      applyStateAtProgress(t, elapsedSec);
    } else {
      if (!settledStaticApplied) {
        applyStateAtProgress(1, elapsedSec);
        settledStaticApplied = true;
      } else {
        // Keep everything on the card static while the circle around the photo keeps moving
        const idleSec = Math.max(0, elapsedSec - (TOTAL_DURATION_MS * 0.36) / 1000);
        hud.update(1, idleSec);
      }
    }
    rafId = requestAnimationFrame(tick);
  }

  function start() {
    if (rafId) cancelAnimationFrame(rafId);
    startTime = null;
    settledStaticApplied = false;
    applyStateAtProgress(0, 0);
    rafId = requestAnimationFrame(tick);
  }

  function seekToProgress(t) {
    if (rafId) cancelAnimationFrame(rafId);
    rafId = null;
    settledStaticApplied = false;
    applyStateAtProgress(clamp01(t), (clamp01(t) * TOTAL_DURATION_MS) / 1000);
  }

  function seekCircleLoop(fraction) {
    if (rafId) cancelAnimationFrame(rafId);
    rafId = null;
    const endAngleDeg = ((TOTAL_DURATION_MS * 0.64) / 1000) * 10;
    applyStateAtProgress(1, TOTAL_DURATION_MS / 1000, endAngleDeg + clamp01(fraction) * 360);
  }

  return { start, seekToProgress, seekCircleLoop };
}
