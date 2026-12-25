// Exercise the production web bundle with an empty, non-persistent browser session.
const { app, BrowserWindow } = require("electron");
const { createServer } = require("node:http");
const { readFileSync, readdirSync, mkdtempSync } = require("node:fs");
const { join } = require("node:path");
const { tmpdir } = require("node:os");
const { setTimeout: delay } = require("node:timers/promises");
const assert = require("node:assert/strict");

const profile = mkdtempSync(join(tmpdir(), "sbc-web-"));
// Headless CI runners may have no GPU context when tearing down a hidden window.
app.disableHardwareAcceleration();
app.setPath("userData", profile);
app.setPath("sessionData", profile);
const timeout = setTimeout(() => { console.error("Web smoke test timed out"); app.exit(1); }, 45000);

async function check() {
  const dist = join(__dirname, "..", "dist");
  const assets = new Map([["/", readFileSync(join(dist, "index.html"))]]);
  for (const name of readdirSync(join(dist, "assets"))) {
    if (name.endsWith(".js")) assets.set("/assets/" + name, readFileSync(join(dist, "assets", name)));
  }
  const server = createServer((req, res) => {
    if (!assets.has(req.url)) return res.writeHead(404).end();
    res.setHeader("Content-Type", req.url === "/" ? "text/html;charset=utf-8" : "text/javascript");
    res.end(assets.get(req.url));
  });
  await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
  const origin = "http://127.0.0.1:" + server.address().port;
  const window = new BrowserWindow({
    show: false, width: 1000, height: 720,
    webPreferences: { partition: "offline-web-smoke", backgroundThrottling: false },
  });
  const web = window.webContents;
  const external = [];
  web.session.webRequest.onBeforeRequest({ urls: ["http://*/*", "https://*/*"] }, (request, callback) => {
    const remote = new URL(request.url).origin !== origin;
    if (remote) external.push(new URL(request.url).origin);
    callback({ cancel: remote });
  });
  const waitFor = async expression => {
    for (let i = 0; i < 80; i++) {
      if (await web.executeJavaScript(expression)) return;
      await delay(100);
    }
    throw new Error("Missing UI state " + expression);
  };
  const click = label => web.executeJavaScript(
    'Array.from(document.querySelectorAll("button")).find(b => b.textContent === ' + JSON.stringify(label) + ').click()'
  );
  await window.loadURL(origin);
  await waitFor('document.querySelector("input[type=search]") !== null');
  assert.equal(await web.executeJavaScript('typeof window.require'), "undefined");
  await web.executeJavaScript(`(() => {
    const input = document.querySelector("input[type=search]");
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(input, "Color Bulb");
    input.dispatchEvent(new Event("input", { bubbles: true }));
  })()`);
  await waitFor('document.querySelectorAll(".MuiCard-root").length === 1 && document.body.innerText.includes("Demo · Color Bulb")');
  await click("Off");
  await waitFor('document.body.innerText.toLowerCase().includes("power: off")');
  window.setContentSize(390, 800);
  await waitFor("window.innerWidth <= 390");
  await waitFor("document.documentElement.scrollWidth <= window.innerWidth");
  await click("Settings");
  await waitFor('document.body.innerText.includes("Polling Interval")');
  assert.equal(await web.executeJavaScript('document.querySelectorAll("input[type=password]").length'), 0);
  await web.executeJavaScript('window.electronStore.set("language", "ja")');
  await window.loadURL(origin);
  await waitFor('document.documentElement.lang === "ja" && document.body.innerText.includes("ポーリング間隔")');
  await waitFor("document.documentElement.scrollWidth <= window.innerWidth");
  assert.deepEqual(external, []);
  console.log("Web bundle passed search, light control, settings, localization, and network isolation");
  clearTimeout(timeout);
  server.close();
  window.close();
}

app.whenReady().then(check).then(() => app.quit(), error => { console.error(error); app.exit(1); });
