// Isometric 3D GitHub Contribution City renderer & smooth skyline animation

const CANVAS_W = 1200;
const CANVAS_H = 620;
const DPR = 2;
const COS30 = Math.cos(Math.PI / 6);
const SIN30 = Math.sin(Math.PI / 6);

function clamp01(v) {
  return Math.max(0, Math.min(1, v));
}

function easeOutCubic(x) {
  const t = clamp01(x);
  return 1 - Math.pow(1 - t, 3);
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function lerpRgb(c1, c2, t) {
  const k = clamp01(t);
  return `rgb(${Math.round(lerp(c1[0], c2[0], k))}, ${Math.round(lerp(c1[1], c2[1], k))}, ${Math.round(lerp(c1[2], c2[2], k))})`;
}

function buildFallbackCalendar() {
  const weeks = [];
  for (let w = 0; w < 53; w++) {
    const days = [];
    for (let d = 0; d < 7; d++) {
      days.push({ weekday: d, contributionCount: 0 });
    }
    weeks.push({ contributionDays: days });
  }
  // Reproduce representative active clusters matching @sxm-fr's recent activity
  const samples = [
    [34, 4, 3],
    [38, 4, 2],
    [48, 2, 1],
    [49, 4, 1],
    [50, 1, 2],
    [50, 3, 7],
    [50, 4, 4],
    [51, 0, 2],
    [51, 2, 11],
    [51, 3, 5],
    [51, 4, 3],
    [51, 5, 2],
    [52, 1, 6],
    [52, 2, 5],
    [52, 3, 4],
  ];
  for (const [w, d, count] of samples) {
    if (weeks[w]?.contributionDays[d]) {
      weeks[w].contributionDays[d].contributionCount = count;
    }
  }
  return {
    login: "sxm-fr",
    totalContributions: 58,
    activeDays: 15,
    busiestDay: 11,
    weeks,
  };
}

async function loadOptionalCityData() {
  if (window.__LIVE_CITY_DATA) return window.__LIVE_CITY_DATA;
  try {
    const res = await fetch("./live-data.json", { cache: "no-store" });
    if (res.ok) return await res.json();
  } catch {
    // Standalone fallback mode
  }
  return buildFallbackCalendar();
}

function prepareGrid(data) {
  const weeks = data.weeks || [];
  let activeDays = 0;
  let busiestDay = 0;
  let computedTotal = 0;

  const cells = [];
  const totalWeeks = Math.max(1, weeks.length);

  weeks.forEach((week, col) => {
    const byWeekday = new Map();
    (week.contributionDays || []).forEach((day, rowIdx) => {
      const weekday = Number.isInteger(day.weekday) ? day.weekday : rowIdx;
      byWeekday.set(weekday, Math.max(0, Number(day.contributionCount || 0)));
    });

    // Ensure every column forms a complete 7-day isometric baseplate without jagged partial ends
    for (let weekday = 0; weekday < 7; weekday++) {
      const count = byWeekday.get(weekday) || 0;
      computedTotal += count;
      if (count > 0) activeDays += 1;
      if (count > busiestDay) busiestDay = count;

      const v = 6 - weekday;
      cells.push({
        col,
        v,
        count,
        depth: col - v,
        wavePos: col / Math.max(1, totalWeeks - 1),
      });
    }
  });

  // Painter's depth order (back-to-front)
  cells.sort((a, b) => a.depth - b.depth || a.col - b.col);

  return {
    totalWeeks,
    totalContributions: data.totalContributions ?? computedTotal,
    activeDays: data.activeDays ?? activeDays,
    busiestDay: data.busiestDay ?? busiestDay,
    login: data.login || "sxm-fr",
    cells,
  };
}

function drawPrism(ctx, cx, cy, dx, dy, h, topFill, leftFill, rightFill, strokeColor, lineWidth) {
  // Top diamond vertices
  const tx = cx;
  const ty = cy - dy - h;
  const rx = cx + dx;
  const ry = cy - h;
  const bx = cx;
  const by = cy + dy - h;
  const lx = cx - dx;
  const ly = cy - h;

  // Left visible face
  ctx.beginPath();
  ctx.moveTo(lx, ly);
  ctx.lineTo(bx, by);
  ctx.lineTo(bx, cy + dy);
  ctx.lineTo(lx, cy);
  ctx.closePath();
  ctx.fillStyle = leftFill;
  ctx.fill();
  if (strokeColor) {
    ctx.strokeStyle = strokeColor;
    ctx.lineWidth = lineWidth;
    ctx.stroke();
  }

  // Right visible face (shaded side)
  ctx.beginPath();
  ctx.moveTo(bx, by);
  ctx.lineTo(rx, ry);
  ctx.lineTo(rx, cy);
  ctx.lineTo(bx, cy + dy);
  ctx.closePath();
  ctx.fillStyle = rightFill;
  ctx.fill();
  if (strokeColor) {
    ctx.strokeStyle = strokeColor;
    ctx.lineWidth = lineWidth;
    ctx.stroke();
  }

  // Top diamond face
  ctx.beginPath();
  ctx.moveTo(tx, ty);
  ctx.lineTo(rx, ry);
  ctx.lineTo(bx, by);
  ctx.lineTo(lx, ly);
  ctx.closePath();
  ctx.fillStyle = topFill;
  ctx.fill();
  if (strokeColor) {
    ctx.strokeStyle = strokeColor;
    ctx.lineWidth = lineWidth;
    ctx.stroke();
  }
}

function renderCity(canvas, grid, animProgress) {
  const ctx = canvas.getContext("2d");
  ctx.save();
  ctx.scale(DPR, DPR);
  ctx.clearRect(0, 0, CANVAS_W, CANVAS_H);

  // Scale isometric grid so 53x7 calendar fits diagonally across right/center of card cleanly
  const step = 13.4;
  const dx = step * COS30;
  const dy = step * SIN30;
  const originX = 416;
  const originY = 152;

  const BASE_H = 5.5;
  const MIN_ACTIVE_H = 9;
  const MAX_ACTIVE_H = 44;
  const maxCount = Math.max(1, grid.busiestDay);

  // Deep midnight navy baseplate + blue family buildings (light blue = less, dark blue = more)
  const ZERO_TOP = "#0e172e";
  const ZERO_LEFT = "#0a1224";
  const ZERO_RIGHT = "#070d1b";
  const GRID_SEAM = "#1b294b";

  // Light ice/sky blue for low contribution counts -> deep royal/sapphire blue for highest counts
  const LOW_TOP = [186, 230, 253];
  const HIGH_TOP = [59, 130, 246];
  const LOW_LEFT = [125, 211, 252];
  const HIGH_LEFT = [37, 99, 235];
  const LOW_RIGHT = [56, 189, 248];
  const HIGH_RIGHT = [30, 64, 175];

  const waveFront = animProgress * 1.16;

  for (let i = 0; i < grid.cells.length; i++) {
    const cell = grid.cells[i];
    const cx = originX + (cell.col + cell.v) * dx;
    const cy = originY + (cell.col - cell.v) * dy;

    if (cell.count <= 0) {
      drawPrism(ctx, cx, cy, dx, dy, BASE_H, ZERO_TOP, ZERO_LEFT, ZERO_RIGHT, GRID_SEAM, 0.85);
      continue;
    }

    const intensity = Math.pow(cell.count / maxCount, 0.92);
    const fullExtra = lerp(MIN_ACTIVE_H, MAX_ACTIVE_H, intensity);

    // Smooth diagonal extrusion wave from oldest week to newest week
    const local = easeOutCubic(clamp01((waveFront - cell.wavePos * 0.8) / 0.36));
    const h = BASE_H + fullExtra * local;

    if (local <= 0.01) {
      drawPrism(ctx, cx, cy, dx, dy, BASE_H, ZERO_TOP, ZERO_LEFT, ZERO_RIGHT, GRID_SEAM, 0.85);
      continue;
    }

    const colorMix = intensity;
    const topFill = lerpRgb(LOW_TOP, HIGH_TOP, colorMix);
    const leftFill = lerpRgb(LOW_LEFT, HIGH_LEFT, colorMix);
    const rightFill = lerpRgb(LOW_RIGHT, HIGH_RIGHT, colorMix);

    drawPrism(
      ctx,
      cx,
      cy,
      dx,
      dy,
      h,
      topFill,
      leftFill,
      rightFill,
      "rgba(147, 197, 253, 0.22)",
      0.65
    );
  }

  ctx.restore();
}

async function init() {
  const data = await loadOptionalCityData();
  const grid = prepareGrid(data);

  document.getElementById("cityTotal").textContent = String(grid.totalContributions);
  document.getElementById("cityActiveDays").textContent = `${grid.activeDays} active days`;
  document.getElementById("cityBusiestDay").textContent = `Busiest day: ${grid.busiestDay}`;
  document.getElementById("cityHandle").textContent = `@${grid.login}`;

  const canvas = document.getElementById("cityCanvas");
  const DURATION_MS = 2600;
  let rafId = null;
  let startTs = null;

  function seekToProgress(t) {
    if (rafId) cancelAnimationFrame(rafId);
    rafId = null;
    renderCity(canvas, grid, clamp01(t));
  }

  function start() {
    if (rafId) cancelAnimationFrame(rafId);
    startTs = null;
    const step = (now) => {
      if (startTs === null) startTs = now;
      const t = Math.min(1, (now - startTs) / DURATION_MS);
      renderCity(canvas, grid, t);
      if (t < 1) {
        rafId = requestAnimationFrame(step);
      }
    };
    renderCity(canvas, grid, 0);
    rafId = requestAnimationFrame(step);
  }

  window.seekCityAnimation = seekToProgress;
  window.replayCityAnimation = start;
  window.__cityReady = true;

  const params = new URLSearchParams(window.location.search);
  if (params.has("t")) {
    seekToProgress(Number(params.get("t")));
  } else {
    start();
  }
}

init().catch((err) => console.error("Contribution City init failed:", err));
