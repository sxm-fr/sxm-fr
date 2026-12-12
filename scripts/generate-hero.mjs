import { spawn, execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const OUT_WEBP = path.join(ROOT, "assets", "hero-living-v2.webp");
const TMP_DIR = "/tmp/sxm-hero-render";
const FRAMES_DIR = path.join(TMP_DIR, "frames");
const HTML_PATH = path.join(TMP_DIR, "hero.html");
const USER_DATA_DIR = path.join(TMP_DIR, "chrome-profile");

function findChrome() {
  const candidates = [
    process.env.CHROME_BIN,
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
    "/usr/bin/google-chrome",
    "/usr/bin/chromium",
    "/usr/bin/chromium-browser",
  ].filter(Boolean);
  for (const c of candidates) {
    if (existsSync(c)) return c;
  }
  throw new Error("Could not find Chrome/Chromium binary");
}

async function fetchLiveData() {
  const token = process.env.GITHUB_TOKEN || process.env.GH_TOKEN;
  const fallback = {
    login: "sxm-fr",
    name: "Saksham Jaiswal",
    repos: 5,
    stars: 1,
    contributions: 55,
    followers: 0,
    languages: ["JavaScript", "CSS", "Python", "HTML"],
    avatarUrl: "https://avatars.githubusercontent.com/u/222282728?s=400&v=4",
  };

  let stats = fallback;
  if (token) {
    const query = `
      query {
        user(login: "sxm-fr") {
          name
          login
          avatarUrl(size: 400)
          followers { totalCount }
          repositories(first: 50, ownerAffiliations: OWNER, isFork: false) {
            nodes {
              stargazerCount
              isPrivate
              languages(first: 5, orderBy: {field: SIZE, direction: DESC}) {
                edges { size node { name } }
              }
            }
          }
          allPublic: repositories(first: 50, ownerAffiliations: OWNER, privacy: PUBLIC) {
            totalCount
          }
          contributionsCollection {
            contributionCalendar { totalContributions }
          }
        }
      }
    `;
    const res = await fetch("https://api.github.com/graphql", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
        "User-Agent": "sxm-fr-hero-generator",
      },
      body: JSON.stringify({ query }),
    });
    if (res.ok) {
      const json = await res.json();
      const u = json?.data?.user;
      if (u) {
        const langMap = {};
        let stars = 0;
        for (const r of u.repositories.nodes) {
          if (r.isPrivate) continue;
          stars += r.stargazerCount;
          for (const e of r.languages.edges) {
            langMap[e.node.name] = (langMap[e.node.name] || 0) + e.size;
          }
        }
        const topLangs = Object.entries(langMap)
          .sort((a, b) => b[1] - a[1])
          .slice(0, 4)
          .map(([k]) => k);
        stats = {
          login: u.login,
          name: u.name || "Saksham Jaiswal",
          repos: u.allPublic.totalCount,
          stars,
          contributions: u.contributionsCollection.contributionCalendar.totalContributions,
          followers: u.followers.totalCount,
          languages: topLangs.length ? topLangs : fallback.languages,
          avatarUrl: u.avatarUrl || fallback.avatarUrl,
        };
      }
    }
  }

  // Fetch avatar and embed as base64 data URI so headless Chrome has zero network dependency during capture
  const avatarRes = await fetch(stats.avatarUrl);
  const avatarBuf = Buffer.from(await avatarRes.arrayBuffer());
  stats.avatarDataUri = `data:image/jpeg;base64,${avatarBuf.toString("base64")}`;
  return stats;
}

function buildHtml(stats) {
  const WIDTH = 1200;
  const HEIGHT = 680;
  const [firstName, ...restName] = stats.name.split(" ");
  const lastName = restName.join(" ") || "Jaiswal";
  const langLine = stats.languages.slice(0, 3).join(" / ");

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8" />
<style>
  @import url('https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800&family=JetBrains+Mono:wght@400;500;600&display=swap');

  * { box-sizing: border-box; margin: 0; padding: 0; }

  html, body {
    width: ${WIDTH}px;
    height: ${HEIGHT}px;
    background: #0d1117;
    color: #e6edf3;
    font-family: 'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;
    -webkit-font-smoothing: antialiased;
    overflow: hidden;
  }

  .mono {
    font-family: 'JetBrains Mono', 'SF Mono', Menlo, Monaco, monospace;
  }

  .frame-wrap {
    width: 100%;
    height: 100%;
    padding: 16px;
  }

  .card {
    position: relative;
    width: 100%;
    height: 100%;
    border-radius: 16px;
    background-color: #06070c;
    background-image:
      linear-gradient(to right, rgba(255, 255, 255, 0.022) 1px, transparent 1px),
      linear-gradient(to bottom, rgba(255, 255, 255, 0.022) 1px, transparent 1px);
    background-size: 38px 38px;
    border: 1px solid #1d2230;
    padding: 30px 44px 26px;
    display: flex;
    flex-direction: column;
    justify-content: space-between;
    overflow: hidden;
  }

  /* Subtle ambient corner glow behind portrait */
  .portrait-ambient {
    position: absolute;
    right: 60px;
    top: 75px;
    width: 420px;
    height: 420px;
    background: radial-gradient(circle, rgba(234, 179, 8, 0.07) 0%, rgba(99, 102, 241, 0.06) 42%, transparent 72%);
    pointer-events: none;
  }

  .top-bar {
    position: relative;
    z-index: 2;
    display: flex;
    align-items: center;
    justify-content: space-between;
    font-size: 12px;
    letter-spacing: 0.16em;
    color: #7c8596;
  }

  .top-right {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    letter-spacing: 0.04em;
    color: #94a3b8;
  }

  .live-dot {
    width: 6.5px;
    height: 6.5px;
    border-radius: 50%;
    background: #eab308;
    box-shadow: 0 0 8px rgba(234, 179, 8, 0.85);
  }

  .center-grid {
    position: relative;
    z-index: 2;
    display: grid;
    grid-template-columns: 1.18fr 0.92fr;
    align-items: center;
    gap: 20px;
    flex: 1;
  }

  .text-slot {
    position: relative;
  }

  .ghost-base {
    opacity: 0.11;
    user-select: none;
  }

  .reveal-layer {
    position: absolute;
    inset: 0;
    will-change: opacity, transform, -webkit-mask-image;
  }

  .kicker {
    font-size: 12.5px;
    letter-spacing: 0.20em;
    color: #ca9a2e;
    font-weight: 500;
  }

  .kicker-wrap {
    margin-bottom: 14px;
  }

  #nameCanvas {
    display: block;
    width: 580px;
    height: 196px;
  }

  .stack-line {
    font-size: 20px;
    font-weight: 500;
    color: #e2e8f0;
    letter-spacing: -0.01em;
  }

  .stack-wrap {
    margin-top: 18px;
  }

  .internet-line {
    font-size: 14.5px;
    color: #8b949e;
  }

  .internet-wrap {
    margin-top: 8px;
  }

  .portrait-stage {
    position: relative;
    width: 400px;
    height: 400px;
    margin-left: auto;
    display: flex;
    align-items: center;
    justify-content: center;
  }

  #portraitCanvas {
    display: block;
    width: 400px;
    height: 400px;
  }

  .bottom-section {
    position: relative;
    z-index: 2;
    border-top: 1px solid #161a24;
    padding-top: 20px;
    display: flex;
    align-items: flex-end;
    justify-content: space-between;
  }

  .metrics-row {
    display: flex;
    align-items: center;
    gap: 44px;
  }

  .metric-box {
    display: flex;
    flex-direction: column;
    gap: 7px;
  }

  .metric-label {
    font-size: 11px;
    letter-spacing: 0.16em;
    color: #7c8596;
  }

  .metric-val {
    font-size: 29px;
    font-weight: 600;
    color: #f8fafc;
    line-height: 1;
  }

  .gold-sep {
    width: 5px;
    height: 5px;
    border-radius: 50%;
    background: #856b26;
    margin-top: 4px;
  }

  .footer-tag {
    font-size: 11.5px;
    color: #5b6475;
    letter-spacing: 0.04em;
  }
</style>
</head>
<body>
  <div class="frame-wrap">
    <div class="card">
      <div class="portrait-ambient"></div>

      <div class="top-bar mono">
        <span>SXM-FR / LIVING IDENTITY</span>
        <span class="top-right"><span class="live-dot" id="liveDot"></span>@${stats.login}</span>
      </div>

      <div class="center-grid">
        <div>
          <div class="text-slot kicker-wrap">
            <div class="kicker mono ghost-base">HELLO, WORLD. I'M</div>
            <div class="kicker mono reveal-layer" id="kickerReveal">HELLO, WORLD. I'M</div>
          </div>

          <canvas id="nameCanvas" width="1160" height="392"></canvas>

          <div class="text-slot stack-wrap">
            <div class="stack-line mono ghost-base">${langLine}</div>
            <div class="stack-line mono reveal-layer" id="stackReveal">${langLine}</div>
          </div>

          <div class="text-slot internet-wrap">
            <div class="internet-line mono ghost-base">On the public internet</div>
            <div class="internet-line mono reveal-layer" id="internetReveal">On the public internet</div>
          </div>
        </div>

        <div class="portrait-stage">
          <canvas id="portraitCanvas" width="800" height="800"></canvas>
        </div>
      </div>

      <div class="bottom-section">
        <div class="metrics-row">
          <div class="metric-box">
            <span class="metric-label mono">REPOSITORIES</span>
            <span class="metric-val mono">${stats.repos}</span>
          </div>
          <span class="gold-sep"></span>
          <div class="metric-box">
            <span class="metric-label mono">STARS</span>
            <span class="metric-val mono">${stats.stars}</span>
          </div>
          <span class="gold-sep"></span>
          <div class="metric-box">
            <span class="metric-label mono">CONTRIBUTIONS</span>
            <span class="metric-val mono">${stats.contributions}</span>
          </div>
          <span class="gold-sep"></span>
          <div class="metric-box">
            <span class="metric-label mono">FOLLOWERS</span>
            <span class="metric-val mono">${stats.followers}</span>
          </div>
        </div>
        <div class="footer-tag mono">github.com/${stats.login}</div>
      </div>
    </div>
  </div>

  <script>
    const FIRST_NAME = ${JSON.stringify(firstName)};
    const LAST_NAME = ${JSON.stringify(lastName)};
    const AVATAR_SRC = ${JSON.stringify(stats.avatarDataUri)};

    // Precompute ASCII mask for "Saksham / Jaiswal"
    const nameCanvas = document.getElementById('nameCanvas');
    const nCtx = nameCanvas.getContext('2d');
    const maskCanvas = document.createElement('canvas');
    maskCanvas.width = 1160;
    maskCanvas.height = 392;
    const mCtx = maskCanvas.getContext('2d');
    mCtx.fillStyle = '#000';
    mCtx.fillRect(0, 0, 1160, 392);
    mCtx.fillStyle = '#fff';
    mCtx.font = "800 156px 'JetBrains Mono', 'SF Mono', Menlo, monospace";
    mCtx.textBaseline = 'top';
    mCtx.fillText(FIRST_NAME, 4, 8);
    mCtx.fillText(LAST_NAME, 4, 194);
    const maskData = mCtx.getImageData(0, 0, 1160, 392).data;

    const nameCells = [];
    const STEP_X = 9;
    const STEP_Y = 11;
    for (let y = 4; y < 388; y += STEP_Y) {
      for (let x = 2; x < 1152; x += STEP_X) {
        const idx = (y * 1160 + x) * 4;
        const val = maskData[idx];
        if (val > 45) {
          nameCells.push({
            x,
            y,
            val,
            row: y < 185 ? 0 : 1,
            nx: Math.min(1, x / 940),
          });
        }
      }
    }

    // Load avatar and precompute #/+ halftone portrait inside the orbital frame (matching reference square-cut pillars + soft bottom fade)
    const portraitCanvas = document.getElementById('portraitCanvas');
    const pCtx = portraitCanvas.getContext('2d');
    const staticPortraitCanvas = document.createElement('canvas');
    staticPortraitCanvas.width = 800;
    staticPortraitCanvas.height = 800;
    const spCtx = staticPortraitCanvas.getContext('2d');

    const avatarImg = new Image();
    window.__ready = new Promise((resolve) => {
      avatarImg.onload = () => {
        const off = document.createElement('canvas');
        off.width = 800;
        off.height = 800;
        const oCtx = off.getContext('2d');
        // Draw square portrait centered inside the orbital ring
        oCtx.drawImage(avatarImg, 130, 115, 540, 540);
        const px = oCtx.getImageData(0, 0, 800, 800).data;

        const CELL = 9.5;
        const cx = 400, cy = 400, clipR = 322;
        spCtx.font = "700 10.5px 'JetBrains Mono', 'SF Mono', Menlo, monospace";
        spCtx.textAlign = 'center';
        spCtx.textBaseline = 'middle';

        for (let y = 115; y < 660; y += CELL) {
          for (let x = 130; x < 670; x += CELL) {
            const ix = Math.round(x);
            const iy = Math.round(y);
            const dx = ix - cx, dy = iy - cy;
            const r = Math.hypot(dx, dy);
            if (r > clipR) continue;
            const idx = (iy * 800 + ix) * 4;
            const red = px[idx], grn = px[idx + 1], blu = px[idx + 2];
            const rawLum = (0.299 * red + 0.587 * grn + 0.114 * blu) / 255;
            if (rawLum < 0.08) continue;

            const lum = Math.pow(rawLum, 0.78);
            const ch = lum > 0.62 ? '+' : '#';
            const rr = Math.min(255, Math.round(red * 1.18 + 14));
            const gg = Math.min(255, Math.round(grn * 1.10 + 10));
            const bb = Math.min(255, Math.round(blu * 1.02 + 6));
            const alpha = 0.52 + 0.46 * lum;
            spCtx.fillStyle = 'rgba(' + rr + ',' + gg + ',' + bb + ',' + alpha.toFixed(3) + ')';
            spCtx.fillText(ch, ix, iy);
          }
        }
        resolve();
      };
      avatarImg.src = AVATAR_SRC;
    });

    function clamp01(v) { return Math.max(0, Math.min(1, v)); }
    function smoothstep(a, b, x) {
      const u = clamp01((x - a) / (b - a));
      return u * u * (3 - 2 * u);
    }

    // Left-to-right ghost wipe helper for HTML text lines (pixel-aligned over ghost base)
    function applyGhostMask(el, t, inStart, inEnd, outStart, outEnd) {
      if (t < outStart) {
        const p = smoothstep(inStart, inEnd, t);
        const edge = (-18 + p * 138).toFixed(1);
        const soft = (-36 + p * 138).toFixed(1);
        el.style.webkitMaskImage = 'linear-gradient(90deg, rgba(0,0,0,1) ' + soft + '%, rgba(0,0,0,0.45) ' + edge + '%, rgba(0,0,0,0) ' + (Number(edge) + 14).toFixed(1) + '%)';
        el.style.opacity = (0.15 + 0.85 * Math.min(1, p * 2.2)).toFixed(3);
      } else {
        const q = smoothstep(outStart, outEnd, t);
        const edge = (-18 + q * 138).toFixed(1);
        const soft = (-36 + q * 138).toFixed(1);
        el.style.webkitMaskImage = 'linear-gradient(90deg, rgba(0,0,0,0) ' + soft + '%, rgba(0,0,0,0.45) ' + edge + '%, rgba(0,0,0,1) ' + (Number(edge) + 14).toFixed(1) + '%)';
        el.style.opacity = (1 - 0.88 * q).toFixed(3);
      }
    }

    window.renderFrame = function(t) {
      const tau = Math.PI * 2;

      // 1. Left-to-right ghost text appearance across HTML lines
      applyGhostMask(document.getElementById('kickerReveal'), t, 0.02, 0.24, 0.78, 0.94);
      applyGhostMask(document.getElementById('stackReveal'), t, 0.16, 0.42, 0.82, 0.96);
      applyGhostMask(document.getElementById('internetReveal'), t, 0.22, 0.48, 0.84, 0.98);

      // 2. Left-to-right ghost reveal on ASCII # display name ("Saksham" then "Jaiswal")
      nCtx.clearRect(0, 0, 1160, 392);
      nCtx.font = "700 11px 'JetBrains Mono', 'SF Mono', Menlo, monospace";
      nCtx.textBaseline = 'middle';

      for (const c of nameCells) {
        const inDelay = c.row === 0 ? 0.05 : 0.12;
        const outDelay = c.row === 0 ? 0.79 : 0.81;

        // Reveal front sweeps left-to-right across nx (0..1)
        const enterFront = (t - inDelay) / 0.26;
        const enterProg = clamp01((enterFront - c.nx * 0.75) / 0.25);

        // Fade front sweeps left-to-right back to ghost base
        const exitFront = (t - outDelay) / 0.16;
        const exitProg = t > outDelay ? clamp01((exitFront - c.nx * 0.70) / 0.30) : 0;

        const vis = enterProg * (1 - exitProg);
        const alpha = 0.10 + 0.90 * vis;

        // Ghost morph: faint ':' / '+' while emerging or dissolving, crisp '#' when settled
        let ch;
        if (vis < 0.25) ch = ':';
        else if (vis < 0.75) ch = '+';
        else ch = c.val < 175 ? '+' : '#';

        // Subtle left-to-right slide as each glyph materializes
        const dx = -10 * (1 - enterProg) + 4 * exitProg;
        const bright = Math.round(180 + 75 * (c.val / 255));
        nCtx.fillStyle = 'rgba(' + bright + ',' + bright + ',' + Math.min(255, bright + 6) + ',' + alpha.toFixed(3) + ')';
        nCtx.fillText(ch, c.x + dx, c.y);
      }

      // 3. Render exact dual thin concentric circles + segmented gold/lavender arcs & micro-dots
      pCtx.clearRect(0, 0, 800, 800);
      pCtx.drawImage(staticPortraitCanvas, 0, 0);

      const deg = (d) => (d * Math.PI) / 180;
      pCtx.save();
      pCtx.translate(400, 400);

      // Two subtle full concentric hairline circles (inner + outer track)
      pCtx.lineWidth = 1.1;
      pCtx.strokeStyle = 'rgba(148, 163, 184, 0.18)';
      pCtx.beginPath();
      pCtx.arc(0, 0, 332, 0, tau);
      pCtx.stroke();

      pCtx.strokeStyle = 'rgba(148, 163, 184, 0.12)';
      pCtx.beginPath();
      pCtx.arc(0, 0, 360, 0, tau);
      pCtx.stroke();

      // Rotating segmented gold (right/top-right/bottom-right) & lavender (left/bottom-left) arcs + ticks
      pCtx.save();
      pCtx.rotate(t * tau);
      pCtx.lineCap = 'round';

      const goldSegments = [
        [-94, -46, 344, 1.5],
        [-22, -19, 344, 1.8],
        [6, 44, 348, 1.5],
        [98, 148, 344, 1.4],
        [-2, 0, 353, 2.0],
      ];
      pCtx.strokeStyle = 'rgba(202, 166, 74, 0.72)';
      for (const [a, b, rad, lw] of goldSegments) {
        pCtx.lineWidth = lw;
        pCtx.beginPath();
        pCtx.arc(0, 0, rad, deg(a), deg(b));
        pCtx.stroke();
      }

      const lavenderSegments = [
        [-152, -118, 344, 1.5],
        [-174, -172, 344, 1.8],
        [138, 198, 346, 1.5],
        [64, 92, 348, 1.4],
        [112, 114, 344, 1.8],
      ];
      pCtx.strokeStyle = 'rgba(148, 138, 214, 0.68)';
      for (const [a, b, rad, lw] of lavenderSegments) {
        pCtx.lineWidth = lw;
        pCtx.beginPath();
        pCtx.arc(0, 0, rad, deg(a), deg(b));
        pCtx.stroke();
      }
      pCtx.restore();
      pCtx.restore();

      // Live indicator pulse
      const dot = document.getElementById('liveDot');
      const dp = 0.55 + 0.45 * Math.sin(t * tau);
      dot.style.opacity = dp.toFixed(2);
    };
  </script>
</body>
</html>`;
}

async function main() {
  rmSync(TMP_DIR, { recursive: true, force: true });
  mkdirSync(FRAMES_DIR, { recursive: true });
  mkdirSync(USER_DATA_DIR, { recursive: true });
  mkdirSync(path.dirname(OUT_WEBP), { recursive: true });

  const stats = await fetchLiveData();
  const html = buildHtml(stats);
  writeFileSync(HTML_PATH, html, "utf8");

  const CHROME = findChrome();
  const WIDTH = 1200;
  const HEIGHT = 680;
  const NUM_FRAMES = 48;
  const FRAME_MS = 70; // 48 * 70ms = 3.36s smooth reveal + hold + ghost dissolve

  const chrome = spawn(CHROME, [
    "--headless=new",
    "--no-sandbox",
    "--disable-gpu",
    "--hide-scrollbars",
    "--remote-debugging-port=0",
    `--user-data-dir=${USER_DATA_DIR}`,
    `--window-size=${WIDTH},${HEIGHT}`,
    `file://${HTML_PATH}`,
  ], { stdio: ["ignore", "pipe", "pipe"] });

  const wsUrl = await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("Chrome CDP timeout")), 15000);
    let stderr = "";
    chrome.stderr.on("data", (chunk) => {
      stderr += chunk.toString();
      const m = stderr.match(/DevTools listening on (ws:\/\/[^\s]+)/);
      if (m) {
        clearTimeout(timer);
        resolve(m[1]);
      }
    });
  });

  const baseHttp = wsUrl.replace("ws://", "http://").split("/devtools/")[0];
  const targets = await (await fetch(`${baseHttp}/json/list`)).json();
  const pageTarget = targets.find((t) => t.type === "page");
  if (!pageTarget) throw new Error("No page target found");

  const ws = new WebSocket(pageTarget.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => {
    ws.addEventListener("open", resolve);
    ws.addEventListener("error", reject);
  });

  let msgId = 1;
  const call = (method, params = {}) =>
    new Promise((resolve, reject) => {
      const id = msgId++;
      const onMsg = (ev) => {
        const data = JSON.parse(ev.data);
        if (data.id === id) {
          ws.removeEventListener("message", onMsg);
          if (data.error) reject(new Error(data.error.message));
          else resolve(data.result);
        }
      };
      ws.addEventListener("message", onMsg);
      ws.send(JSON.stringify({ id, method, params }));
    });

  await call("Emulation.setDeviceMetricsOverride", {
    width: WIDTH,
    height: HEIGHT,
    deviceScaleFactor: 1.5,
    mobile: false,
  });

  // Wait for fonts + avatar precomputation
  await call("Runtime.evaluate", { expression: "window.__ready", awaitPromise: true });
  await new Promise((r) => setTimeout(r, 700));

  const framePaths = [];
  for (let i = 0; i < NUM_FRAMES; i++) {
    const t = i / NUM_FRAMES;
    await call("Runtime.evaluate", { expression: `window.renderFrame(${t})` });
    await new Promise((r) => setTimeout(r, 15));
    const { data } = await call("Page.captureScreenshot", { format: "png" });
    const fp = path.join(FRAMES_DIR, `frame_${String(i).padStart(3, "0")}.png`);
    writeFileSync(fp, Buffer.from(data, "base64"));
    framePaths.push(fp);
  }

  ws.close();
  chrome.kill();

  const args = ["-loop", "0", "-min_size", "-mixed", "-q", "90"];
  for (const fp of framePaths) {
    args.push("-d", String(FRAME_MS), fp);
  }
  args.push("-o", OUT_WEBP);

  execFileSync("img2webp", args, { stdio: "inherit" });
  console.log(`Generated ${OUT_WEBP} (${readFileSync(OUT_WEBP).length} bytes)`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
