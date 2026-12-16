import { spawn, execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import http from "node:http";
import path from "node:path";

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const EXP_DIR = path.join(ROOT, "experience-card");
const OUT_WEBP = path.join(ROOT, "assets", "experience-card-v2.webp");
const TMP_DIR = "/tmp/sxm-exp-render";
const PNG_PATH = path.join(TMP_DIR, "experience.png");
const USER_DATA_DIR = path.join(TMP_DIR, "chrome-profile");

const MIME_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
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

function startStaticServer() {
  const server = http.createServer((req, res) => {
    const reqUrl = new URL(req.url || "/", "http://127.0.0.1");
    const relPath = reqUrl.pathname === "/" ? "index.html" : reqUrl.pathname.replace(/^\/+/, "");
    const safePath = path.resolve(EXP_DIR, relPath);
    if (!safePath.startsWith(EXP_DIR) || !existsSync(safePath)) {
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
    server.listen(0, "127.0.0.1", () => resolve({ server, port: server.address().port }));
  });
}

async function main() {
  rmSync(TMP_DIR, { recursive: true, force: true });
  mkdirSync(USER_DATA_DIR, { recursive: true });
  mkdirSync(path.dirname(OUT_WEBP), { recursive: true });

  const { server, port } = await startStaticServer();
  const CHROME = findChrome();
  const WIDTH = 1200;
  const HEIGHT = 630;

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
      `http://127.0.0.1:${port}/index.html`,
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
      deviceScaleFactor: 2,
      mobile: false,
    });

    const deadline = Date.now() + 20000;
    while (true) {
      if (Date.now() > deadline) throw new Error("Experience readiness timed out");
      try {
        const res = await call("Runtime.evaluate", {
          expression: `Boolean(window.location.href.startsWith("http://127.0.0.1") && document.getElementById("expCard"))`,
          returnByValue: true,
        });
        if (res?.result?.value === true) break;
      } catch {
        // Ignore transient navigation context replacement
      }
      await new Promise((r) => setTimeout(r, 50));
    }

    await call("Runtime.evaluate", {
      expression: `(async () => {
        await document.fonts.ready;
        document.documentElement.style.background = "transparent";
        document.body.style.background = "transparent";
        const vp = document.querySelector(".exp-viewport");
        if (vp) { vp.style.padding = "0"; vp.style.minHeight = "100vh"; }
        return true;
      })()`,
      awaitPromise: true,
    });
    await new Promise((r) => setTimeout(r, 150));

    const { data } = await call("Page.captureScreenshot", {
      format: "png",
      omitBackground: true,
    });
    writeFileSync(PNG_PATH, Buffer.from(data, "base64"));

    execFileSync("cwebp", ["-lossless", "-z", "6", PNG_PATH, "-o", OUT_WEBP], { stdio: "inherit" });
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
