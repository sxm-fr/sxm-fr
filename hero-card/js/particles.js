// Deterministic dot-matrix typography engine for name display

function clamp01(v) {
  return Math.max(0, Math.min(1, v));
}

function hash2D(x, y) {
  const s = Math.sin(x * 12.9898 + y * 78.233) * 43758.5453;
  return s - Math.floor(s);
}

/**
 * Precomputes the segmented dot-matrix / # glyph cells for "Saksham" and "Jaiswal".
 */
export function buildNameGlyphs() {
  const W = 1240;
  const H = 460;
  const mask = document.createElement("canvas");
  mask.width = W;
  mask.height = H;
  const mCtx = mask.getContext("2d");
  mCtx.fillStyle = "#000";
  mCtx.fillRect(0, 0, W, H);
  mCtx.fillStyle = "#fff";
  mCtx.font = "800 186px 'JetBrains Mono', 'SF Mono', Menlo, monospace";
  mCtx.textBaseline = "top";
  mCtx.fillText("Saksham", 4, 8);
  mCtx.fillText("Jaiswal", 4, 232);
  const px = mCtx.getImageData(0, 0, W, H).data;

  const cells = [];
  const STEP_X = 11;
  const STEP_Y = 13;
  for (let y = 6; y < 454; y += STEP_Y) {
    for (let x = 2; x < 1230; x += STEP_X) {
      const val = px[(y * W + x) * 4];
      if (val > 45) {
        cells.push({
          x,
          y,
          val,
          row: y < 224 ? 0 : 1,
          nx: clamp01(x / 880),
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

  ctx.font = "700 13px 'JetBrains Mono', 'SF Mono', Menlo, monospace";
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

    if (local < 0.65) {
      ctx.fillStyle = c.seed > 0.45
        ? `rgba(251, 191, 36, ${local.toFixed(3)})`
        : `rgba(56, 189, 248, ${local.toFixed(3)})`;
    } else {
      const bright = Math.round(218 + 37 * (c.val / 255));
      ctx.fillStyle = `rgba(${bright},${bright},255,${local.toFixed(3)})`;
    }
    ctx.fillText(ch, c.x, c.y);
  }
}
