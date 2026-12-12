import { createHud } from "./hud.js";
import { buildNameGlyphs, renderNameGlyphs } from "./particles.js";
import { createAnimationController } from "./animation.js";

const SVG_NS = "http://www.w3.org/2000/svg";

async function loadOptionalLiveData() {
  if (window.__LIVE_HERO_DATA) return window.__LIVE_HERO_DATA;
  try {
    const res = await fetch("./live-data.json", { cache: "no-store" });
    if (res.ok) return await res.json();
  } catch {
    // Standalone mode falls back to baked defaults
  }
  return null;
}

function applyLiveData(liveData, dom) {
  if (!liveData) return;

  if (dom.stack && Array.isArray(liveData.languages) && liveData.languages.length > 0) {
    dom.stack.textContent = liveData.languages.slice(0, 3).join(" / ");
  } else if (dom.stack && typeof liveData.stack === "string" && liveData.stack.trim()) {
    dom.stack.textContent = liveData.stack.trim();
  }

  const statKeyMap = {
    contributions: liveData.contributions,
    stars: liveData.stars,
    repos: liveData.repos,
  };
  dom.statGroups.forEach((group) => {
    const key = group.dataset.stat;
    const nextVal = statKeyMap[key];
    if (nextVal === undefined || nextVal === null) return;
    const valueEl = group.querySelector(".stat-value");
    if (valueEl) valueEl.textContent = String(nextVal);
  });
}

async function createVectorPortrait(svgEl) {
  const res = await fetch("./assets/portrait-vector.svg");
  if (!res.ok) {
    throw new Error(`Failed to load portrait vector SVG (${res.status})`);
  }
  const rawSvg = await res.text();
  const doc = new DOMParser().parseFromString(rawSvg, "image/svg+xml");
  const sourceSvg = doc.documentElement;

  svgEl.innerHTML = "";

  const defs = document.createElementNS(SVG_NS, "defs");

  const circleClip = document.createElementNS(SVG_NS, "clipPath");
  circleClip.setAttribute("id", "portraitCircleClip");
  const circle = document.createElementNS(SVG_NS, "circle");
  circle.setAttribute("cx", "400");
  circle.setAttribute("cy", "400");
  circle.setAttribute("r", "326");
  circleClip.appendChild(circle);
  defs.appendChild(circleClip);

  const scanClip = document.createElementNS(SVG_NS, "clipPath");
  scanClip.setAttribute("id", "portraitScanClip");
  const scanRect = document.createElementNS(SVG_NS, "rect");
  scanRect.setAttribute("x", "0");
  scanRect.setAttribute("y", "0");
  scanRect.setAttribute("width", "800");
  scanRect.setAttribute("height", "0");
  scanClip.appendChild(scanRect);
  defs.appendChild(scanClip);

  svgEl.appendChild(defs);

  const outerGroup = document.createElementNS(SVG_NS, "g");
  outerGroup.setAttribute("clip-path", "url(#portraitCircleClip)");

  const revealGroup = document.createElementNS(SVG_NS, "g");
  revealGroup.setAttribute("clip-path", "url(#portraitScanClip)");

  const vectorRoot = document.createElementNS(SVG_NS, "g");
  vectorRoot.setAttribute("transform", "translate(76, 74) scale(0.72)");
  for (const child of Array.from(sourceSvg.children)) {
    vectorRoot.appendChild(document.importNode(child, true));
  }
  revealGroup.appendChild(vectorRoot);

  outerGroup.appendChild(revealGroup);
  svgEl.appendChild(outerGroup);

  return {
    update(beamTopPct, scanProg, settledAlpha) {
      if (scanProg <= 0) {
        scanRect.setAttribute("height", "0");
        return;
      }
      const revealY = Math.min(800, 800 * (beamTopPct / 100));
      const h = settledAlpha >= 1 ? 800 : Math.max(0, revealY);
      scanRect.setAttribute("height", h.toFixed(2));
    },
  };
}

async function init() {
  const hudSvg = document.getElementById("hudSvg");
  const portraitSvg = document.getElementById("portraitSvg");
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
  };

  const liveData = await loadOptionalLiveData();
  applyLiveData(liveData, dom);

  const hud = createHud(hudSvg);
  const nameCells = buildNameGlyphs();
  const vectorPortrait = await createVectorPortrait(portraitSvg);

  const controller = createAnimationController({
    hud,
    vectorPortrait,
    nameCanvas,
    nameCells,
    renderName: renderNameGlyphs,
    dom,
  });

  // Expose deterministic replay & inspection hooks
  window.replayHeroAnimation = () => controller.start();
  window.seekHeroAnimation = (t) => controller.seekToProgress(t);
  window.seekHeroCircleLoop = (fraction) => controller.seekCircleLoop(fraction);
  window.__heroReady = true;

  const params = new URLSearchParams(window.location.search);
  if (params.has("t")) {
    controller.seekToProgress(Number(params.get("t")));
  } else {
    controller.start();
  }
}

init().catch((err) => console.error("Hero card initialization failed:", err));
