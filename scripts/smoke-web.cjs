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
  const bulb = `document.querySelector('button[aria-label="Demo · Color Bulb"]')?.closest(".MuiCard-root")`;
  await waitFor(`!!${bulb}?.querySelector('[role="img"][aria-label="Power: On"]')`);
  // Check both the row alignment and the percentage inside the battery body.
  const alignedIndicators = `(() => {
    const centers = [...document.querySelectorAll('.MuiCard-root [role="img"].power')].map(badge => {
      const rect = badge.getBoundingClientRect();
      return rect.top + rect.height / 2 - badge.closest('.MuiCard-root').getBoundingClientRect().top;
    });
    const batteries = [...document.querySelectorAll('.MuiCard-root [role="img"].battery')];
    return centers.length > 1 && Math.max(...centers) - Math.min(...centers) < 1 &&
      batteries.length > 0 && batteries.every(badge => {
        const body = badge.getBoundingClientRect();
        const text = badge.firstElementChild.getBoundingClientRect();
        return text.left >= body.left && text.right <= body.right &&
          Math.abs(text.left + text.width / 2 - body.left - body.width / 2) < 0.5 &&
          Math.abs(text.top + text.height / 2 - body.top - body.height / 2) < 0.5;
      });
  })()`;
  await waitFor(alignedIndicators);
  await waitFor(`(() => {
    const label = [...document.querySelectorAll(".MuiChip-label")].find(
      el => el.textContent === "Main Light Color Temperature: 4000K"
    );
    return label && label.scrollWidth <= label.clientWidth && label.scrollHeight <= label.clientHeight;
  })()`);
  assert.equal(await web.executeJavaScript('typeof window.require'), "undefined");
  assert.equal(await web.executeJavaScript('document.querySelectorAll("input[type=search]").length'), 0);
  const bulbButton = label => `Array.from(${bulb}.querySelectorAll("button")).find(b => b.textContent === ${JSON.stringify(label)})`;
  await web.executeJavaScript(`${bulbButton("Off")}.click()`);
  await waitFor(`!!${bulb}?.querySelector('[role="img"][aria-label="Power: Off"]')`);
  window.setContentSize(390, 800);
  await waitFor("window.innerWidth <= 390");
  await waitFor("document.documentElement.scrollWidth <= window.innerWidth");
  await waitFor(alignedIndicators);
  await click("Reorder");
  await waitFor(`(() => {
    const card = ${bulb};
    const handle = card?.closest('[draggable="true"]')?.querySelector('button[aria-label="Reorder"]');
    const power = card?.querySelector('[aria-label="Power: Off"]');
    if (!handle || !power) return false;
    const a = handle.getBoundingClientRect();
    const b = power.getBoundingClientRect();
    return b.right <= a.left || b.top >= a.bottom;
  })()`);
  await waitFor(`${bulbButton("On")}?.offsetHeight > 0`);
  await web.executeJavaScript(`${bulbButton("On")}.click()`);
  await waitFor(`!!${bulb}?.querySelector('[role="img"][aria-label="Power: On"]')`);
  await click("Done");
  await click("Settings");
  await waitFor('document.body.innerText.includes("Polling Interval")');
  assert.equal(await web.executeJavaScript('document.querySelectorAll("input[type=password]").length'), 0);
  await web.executeJavaScript('window.electronStore.set("language", "ja")');
  await web.executeJavaScript('window.electronStore.set("pinnedEnvironmentDeviceIds", ["mock-meterCo2", "mock-plugMiniJp"])');
  await window.loadURL(origin);
  await waitFor('document.documentElement.lang === "ja" && document.body.innerText.includes("ポーリング間隔")');
  await waitFor(`(() => {
    const pin = document.querySelector("header button[aria-haspopup=menu]");
    if (!pin?.textContent.includes("600 ppm") || !pin.textContent.includes("+1")) return false;
    const bounds = pin.getBoundingClientRect();
    return [...pin.querySelectorAll(".MuiTypography-root")].every(value => {
      const rect = value.getBoundingClientRect();
      return value.scrollWidth <= value.clientWidth && rect.left >= bounds.left && rect.right <= bounds.right;
    });
  })()`);
  await waitFor("document.documentElement.scrollWidth <= window.innerWidth");
  await click("デバイス");
  await waitFor(alignedIndicators);
  await waitFor(`[...document.querySelectorAll(".MuiChip-label")].every(
    label => label.scrollWidth <= label.clientWidth && label.scrollHeight <= label.clientHeight
  )`);
  assert.deepEqual(external, []);
  console.log("Web bundle passed device list, light control, settings, localization, and network isolation");
  clearTimeout(timeout);
  server.close();
  window.close();
}

app.whenReady().then(check).then(() => app.quit(), error => { console.error(error); app.exit(1); });
