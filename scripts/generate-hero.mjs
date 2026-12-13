import { spawn, execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import http from "node:http";
import path from "node:path";

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const HERO_DIR = path.join(ROOT, "hero-card");
const OUT_WEBP = path.join(ROOT, "assets", "hero-living-v11.webp");
const TMP_DIR = "/tmp/sxm-hero-render";
const FRAMES_DIR = path.join(TMP_DIR, "frames");
const USER_DATA_DIR = path.join(TMP_DIR, "chrome-profile");

const MIME_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".svg": "image/svg+xml; charset=utf-8",
};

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
    repos: 4,
    stars: 1,
    contributions: 55,
    followers: 0,
    languages: ["JavaScript", "CSS", "HTML"],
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
          .slice(0, 3)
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

  return stats;
}

function startStaticServer(liveData) {
  const server = http.createServer((req, res) => {
    const reqUrl = new URL(req.url || "/", "http://127.0.0.1");
    if (reqUrl.pathname === "/live-data.json") {
      res.writeHead(200, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" });
      res.end(JSON.stringify(liveData));
      return;
    }

    const relPath = reqUrl.pathname === "/" ? "index.html" : reqUrl.pathname.replace(/^\/+/, "");
    const safePath = path.resolve(HERO_DIR, relPath);
    if (!safePath.startsWith(HERO_DIR) || !existsSync(safePath)) {
      res.writeHead(404);
      res.end("Not found");
      return;
    }

    const ext = path.extname(safePath).toLowerCase();
    res.writeHead(200, { "Content-Type": MIME_TYPES[ext] || "application/octet-stream" });
    res.end(readFileSync(safePath));
  });

  return new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const addr = server.address();
      resolve({ server, port: addr.port });
    });
  });
}

async function main() {
  rmSync(TMP_DIR, { recursive: true, force: true });
  mkdirSync(FRAMES_DIR, { recursive: true });
  mkdirSync(USER_DATA_DIR, { recursive: true });
  mkdirSync(path.dirname(OUT_WEBP), { recursive: true });

  const stats = await fetchLiveData();
  console.log("Fetched stats:", {
    login: stats.login,
    repos: stats.repos,
    stars: stats.stars,
    contributions: stats.contributions,
    followers: stats.followers,
    languages: stats.languages,
  });

  const { server, port } = await startStaticServer(stats);
  const CHROME = findChrome();
  const WIDTH = 1200;
  const HEIGHT = 675;
  // Stage 1: Full scan reveal (56 frames @ 70ms = 3.92s)
  // Stage 2: Static card with smooth 25 FPS 360deg orbital rotation (240 frames @ 40ms = 9.6s, 1.5deg/frame)
  const REVEAL_FRAMES = 56;
  const REVEAL_MS = 70;
  const SPIN_FRAMES = 240;
  const SPIN_MS = 40;

  let chrome;
  let ws;
  try {
    chrome = spawn(CHROME, [
      "--headless=new",
      "--no-sandbox",
      "--disable-gpu",
      "--hide-scrollbars",
      "--remote-debugging-port=0",
      `--user-data-dir=${USER_DATA_DIR}`,
      `--window-size=${WIDTH},${HEIGHT}`,
      `http://127.0.0.1:${port}/index.html?t=0`,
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

    ws = new WebSocket(pageTarget.webSocketDebuggerUrl);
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
      deviceScaleFactor: 1,
      mobile: false,
    });

    // Wait for navigation, fonts, and particle precomputation via Node-side polling
    const deadline = Date.now() + 20000;
    while (true) {
      if (Date.now() > deadline) {
        throw new Error("Hero readiness timed out");
      }
      try {
        const res = await call("Runtime.evaluate", {
          expression: `Boolean(window.location.href.startsWith("http://127.0.0.1") && window.__heroReady)`,
          returnByValue: true,
        });
        if (res?.result?.value === true) break;
      } catch {
        // Navigation may destroy the initial execution context before page settles
      }
      await new Promise((r) => setTimeout(r, 50));
    }

    await call("Runtime.evaluate", {
      expression: `(async () => {
        await document.fonts.ready;
        document.documentElement.style.background = "transparent";
        document.body.style.background = "transparent";
        const vp = document.querySelector(".hero-viewport");
        if (vp) { vp.style.padding = "0"; vp.style.minHeight = "100vh"; }
        return true;
      })()`,
      awaitPromise: true,
    });
    await new Promise((r) => setTimeout(r, 150));

    const frameEntries = [];
    for (let i = 0; i < REVEAL_FRAMES; i++) {
      const t = i / (REVEAL_FRAMES - 1);
      await call("Runtime.evaluate", { expression: `window.seekHeroAnimation(${t})` });
      await new Promise((r) => setTimeout(r, 14));
      const { data } = await call("Page.captureScreenshot", {
        format: "png",
        omitBackground: true,
      });
      const fp = path.join(FRAMES_DIR, `frame_${String(frameEntries.length).padStart(3, "0")}.png`);
      writeFileSync(fp, Buffer.from(data, "base64"));
      frameEntries.push({ fp, delay: REVEAL_MS });
    }

    for (let j = 1; j <= SPIN_FRAMES; j++) {
      const frac = j / SPIN_FRAMES;
      await call("Runtime.evaluate", { expression: `window.seekHeroCircleLoop(${frac})` });
      await new Promise((r) => setTimeout(r, 14));
      const { data } = await call("Page.captureScreenshot", {
        format: "png",
        omitBackground: true,
      });
      const fp = path.join(FRAMES_DIR, `frame_${String(frameEntries.length).padStart(3, "0")}.png`);
      writeFileSync(fp, Buffer.from(data, "base64"));
      frameEntries.push({ fp, delay: SPIN_MS });
    }

    // Encode near-lossless loop so reveal + 360deg orbital spin render without any square YUV artifact
    const args = ["-loop", "0", "-min_size", "-near_lossless", "75"];
    for (const entry of frameEntries) {
      args.push("-d", String(entry.delay), entry.fp);
    }
    args.push("-o", OUT_WEBP);

    execFileSync("img2webp", args, { stdio: "inherit" });
    console.log(`Generated ${OUT_WEBP} (${readFileSync(OUT_WEBP).length} bytes)`);
  } finally {
    if (ws) ws.close();
    if (chrome) chrome.kill();
    server.close();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
