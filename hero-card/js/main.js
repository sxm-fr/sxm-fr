import { createHud } from "./hud.js";
import {
  buildNameGlyphs,
  buildPortraitParticles,
  renderNameGlyphs,
  renderPortraitParticles,
} from "./particles.js";
import { createAnimationController } from "./animation.js";

async function loadOptionalLiveData() {
  if (window.__LIVE_HERO_DATA) return window.__LIVE_HERO_DATA;
  try {
    const res = await fetch("./live-data.json", { cache: "no-store" });
    if (res.ok) return await res.json();
  } catch {
    // Standalone mode falls back to baked defaults and ./assets/avatar.png
  }
  return null;
}

function applyLiveData(liveData, dom) {
  if (!liveData) return "./assets/avatar.png";

  if (dom.stack && Array.isArray(liveData.languages) && liveData.languages.length > 0) {
    dom.stack.textContent = liveData.languages.slice(0, 3).join(" / ");
  } else if (dom.stack && typeof liveData.stack === "string" && liveData.stack.trim()) {
    dom.stack.textContent = liveData.stack.trim();
  }

  const statValues = [
    liveData.repos,
    liveData.stars,
    liveData.contributions,
    liveData.followers,
  ];
  dom.statGroups.forEach((group, idx) => {
    const nextVal = statValues[idx];
    if (nextVal === undefined || nextVal === null) return;
    const valueEl = group.querySelector(".stat-value");
    if (valueEl) valueEl.textContent = String(nextVal);
  });

  return liveData.avatarDataUri || "./assets/avatar.png";
}

async function init() {
  const hudSvg = document.getElementById("hudSvg");
  const portraitCanvas = document.getElementById("portraitCanvas");
  const nameCanvas = document.getElementById("nameCanvas");

  const dom = {
    header: document.getElementById("cardHeader"),
    ambient: document.getElementById("portraitAmbient"),
    greeting: document.getElementById("greetingText"),
    stack: document.getElementById("stackText"),
    sub: document.getElementById("subText"),
    scanBeam: document.getElementById("scanBeam"),
    divider: document.getElementById("footerDivider"),
    statGroups: Array.from(document.querySelectorAll(".stat-group")),
    statDots: Array.from(document.querySelectorAll(".stat-dot")),
    brandMark: document.getElementById("brandMark"),
  };

  const liveData = await loadOptionalLiveData();
  const avatarSrc = applyLiveData(liveData, dom);

  const hud = createHud(hudSvg);
  const nameCells = buildNameGlyphs();
  const portraitParticles = await buildPortraitParticles(avatarSrc);

  const controller = createAnimationController({
    hud,
    portraitCanvas,
    portraitParticles,
    renderPortrait: renderPortraitParticles,
    nameCanvas,
    nameCells,
    renderName: renderNameGlyphs,
    dom,
  });

  // Expose deterministic replay & inspection hooks
  window.replayHeroAnimation = () => controller.start();
  window.seekHeroAnimation = (t) => controller.seekToProgress(t);
  window.__heroReady = true;

  // Support optional ?t=0..1 query parameter for frame-by-frame QA verification
  const params = new URLSearchParams(window.location.search);
  if (params.has("t")) {
    controller.seekToProgress(Number(params.get("t")));
  } else {
    controller.start();
  }
}

init().catch((err) => console.error("Hero card initialization failed:", err));
