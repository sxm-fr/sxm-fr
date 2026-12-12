// Deterministic particle-portrait & dot-matrix typography engine

function clamp01(v) {
  return Math.max(0, Math.min(1, v));
}

function hash2D(x, y) {
  const s = Math.sin(x * 12.9898 + y * 78.233) * 43758.5453;
  return s - Math.floor(s);
}

/**
 * Loads ./assets/avatar.png and samples its pixel brightness & color into
 * # and + particle glyphs with warm amber/gold and cool highlight tones.
 */
export async function buildPortraitParticles(imgSrc) {
  const img = new Image();
  img.src = imgSrc;
  await new Promise((resolve, reject) => {
    img.onload = resolve;
    img.onerror = reject;
  });

  const SIZE = 800;
  const off = document.createElement("canvas");
  off.width = SIZE;
  off.height = SIZE;
  const ctx = off.getContext("2d");
  // Match cropped portrait scale inside the 800x800 circular HUD
  ctx.drawImage(img, 128, 108, 544, 544);
  const data = ctx.getImageData(0, 0, SIZE, SIZE).data;

  const particles = [];
  const CELL = 10;
  const cx = 400;
  const cy = 400;
  const clipR = 324;

  for (let y = 112; y < 658; y += CELL) {
    for (let x = 128; x < 672; x += CELL) {
      const dx = x - cx;
      const dy = y - cy;
      const dist = Math.hypot(dx, dy);
      if (dist > clipR) continue;

      const idx = (y * SIZE + x) * 4;
      const r = data[idx];
      const g = data[idx + 1];
      const b = data[idx + 2];
      const rawLum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;

      // Strip pale cream outer wall on upper/left background while keeping warm wood trim, face, and right edge
      const nx = (x - 128) / 544;
      const ny = (y - 108) / 544;
      const isLeftCreamBg = nx < 0.14 && rawLum > 0.65;
      const isTopCreamBg = ny < 0.14 && nx > 0.15 && nx < 0.80 && rawLum > 0.62;
      const isRightInnerWall = nx > 0.72 && nx < 0.87 && ny < 0.65 && rawLum > 0.70;
      if (isLeftCreamBg || isTopCreamBg || isRightInnerWall) continue;
      if (rawLum < 0.08) continue;

      const lum = Math.pow(rawLum, 0.70);
      const ch = lum > 0.62 ? "+" : "#";

      // Gentle face contrast boost so facial features remain crisp on #050914
      const inFace = nx > 0.24 && nx < 0.74 && ny > 0.16 && ny < 0.78;
      const lift = inFace ? 1.24 : 1.15;
      const rr = Math.min(255, Math.round(r * lift + (inFace ? 16 : 10)));
      const gg = Math.min(255, Math.round(g * (lift * 0.94) + (inFace ? 10 : 6)));
      const bb = Math.min(255, Math.round(b * 0.96 + 4));
      const alpha = (inFace ? 0.56 : 0.46) + 0.44 * lum;

      particles.push({
        x,
        y,
        ny: (y - 112) / (658 - 112), // normalized vertical position for scan beam reveal
        ch,
        r: rr,
        g: gg,
        b: bb,
        alpha,
        jitter: (hash2D(x, y) - 0.5) * 10,
        seed: hash2D(y, x),
      });
    }
  }

  return particles;
}

/**
 * Renders the portrait particles progressively as the horizontal scanning beam sweeps downward.
 */
export function renderPortraitParticles(canvas, particles, scanYNorm, settledAlpha) {
  const ctx = canvas.getContext("2d");
  ctx.clearRect(0, 0, canvas.width, canvas.height);

  if (scanYNorm <= 0) return;

  ctx.font = "500 10px 'JetBrains Mono', 'SF Mono', Menlo, monospace";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";

  for (let i = 0; i < particles.length; i++) {
    const p = particles[i];
    if (p.ny > scanYNorm) continue;

    // Reconstruction zone right behind the scanning beam
    const distBehind = scanYNorm - p.ny;
    const lock = clamp01(distBehind / 0.12);
    const easedLock = lock * lock * (3 - 2 * lock);

    const yOffset = (1 - easedLock) * p.jitter;
    const ch = easedLock < 0.45 ? (p.seed > 0.5 ? ":" : "+") : p.ch;

    // Brief warm amber excitation right at the scan frontier, settling into true pixel color
    const excite = (1 - easedLock) * (1 - settledAlpha);
    const rr = Math.round(p.r + (232 - p.r) * excite);
    const gg = Math.round(p.g + (182 - p.g) * excite);
    const bb = Math.round(p.b + (72 - p.b) * excite);
    const alpha = p.alpha * easedLock;

    if (alpha < 0.02) continue;
    ctx.fillStyle = `rgba(${rr},${gg},${bb},${alpha.toFixed(3)})`;
    ctx.fillText(ch, p.x, p.y + yOffset);
  }
}

/**
 * Precomputes the segmented dot-matrix / # glyph cells for "Saksham" and "Jaiswal".
 */
export function buildNameGlyphs() {
  const W = 1160;
  const H = 390;
  const mask = document.createElement("canvas");
  mask.width = W;
  mask.height = H;
  const mCtx = mask.getContext("2d");
  mCtx.fillStyle = "#000";
  mCtx.fillRect(0, 0, W, H);
  mCtx.fillStyle = "#fff";
  mCtx.font = "800 156px 'JetBrains Mono', 'SF Mono', Menlo, monospace";
  mCtx.textBaseline = "top";
  mCtx.fillText("Saksham", 4, 8);
  mCtx.fillText("Jaiswal", 4, 194);
  const px = mCtx.getImageData(0, 0, W, H).data;

  const cells = [];
  const STEP_X = 9;
  const STEP_Y = 11;
  for (let y = 4; y < 386; y += STEP_Y) {
    for (let x = 2; x < 1152; x += STEP_X) {
      const val = px[(y * W + x) * 4];
      if (val > 45) {
        cells.push({
          x,
          y,
          val,
          row: y < 185 ? 0 : 1,
          nx: clamp01(x / 840),
          seed: hash2D(x, y),
        });
      }
    }
  }
  return cells;
}

/**
 * Renders "Saksham" (row 0) then "Jaiswal" (row 1) using progressive character/dot materialization.
 */
export function renderNameGlyphs(canvas, cells, row0Prog, row1Prog) {
  const ctx = canvas.getContext("2d");
  ctx.clearRect(0, 0, canvas.width, canvas.height);

  if (row0Prog <= 0 && row1Prog <= 0) return;

  ctx.font = "700 11px 'JetBrains Mono', 'SF Mono', Menlo, monospace";
  ctx.textBaseline = "middle";

  for (let i = 0; i < cells.length; i++) {
    const c = cells[i];
    const rowProg = c.row === 0 ? row0Prog : row1Prog;
    if (rowProg <= 0) continue;

    // Progressive character-by-character dot reveal from left to right without sliding
    const local = clamp01((rowProg - c.nx * 0.72) / 0.28);
    if (local <= 0.01) continue;

    let ch;
    if (local < 0.35) ch = ":";
    else if (local < 0.75) ch = "+";
    else ch = c.val < 175 ? "+" : "#";

    const bright = Math.round(182 + 73 * (c.val / 255));
    ctx.fillStyle = `rgba(${bright},${bright},${Math.min(255, bright + 6)},${local.toFixed(3)})`;
    ctx.fillText(ch, c.x, c.y);
  }
}
