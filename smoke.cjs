// Run with Electron after npm run build. Never boot a test against the user's app profile.
const { app, session, safeStorage } = require("electron");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { setTimeout: delay } = require("node:timers/promises");
const dir = fs.mkdtempSync(path.join(require("node:os").tmpdir(), "sbc-test-"));
const profile = path.join(dir, "profile");
fs.mkdirSync(profile);
app.setPath("userData", profile);
app.setPath("sessionData", profile);
const demo = process.argv.includes("--demo");
if (demo || process.argv.includes("--packaged")) {
  // Simulate a packaged app launched from a development shell with a real profile.
  require("electron-updater").autoUpdater.checkForUpdates = async () => { throw Error("offline"); };
  Object.defineProperty(app, "isPackaged", { value: true });
  delete process.env.VITE_APP_MODE;
  process.env.NODE_ENV = "development";
} else {
  delete process.env.NODE_ENV;
}
const timeout = setTimeout(() => { console.error("Electron smoke test timed out"); app.exit(1); }, 25000);

const config = path.join(profile, "switchbot-controller-config.json");
const legacyPath = path.join(dir, "app", "switchbot-client-config.json");
const original = JSON.stringify({ pinnedEnvironmentDeviceId: "old", apiToken: "sample", apiSecret: "sample" });
const legacy = process.argv.includes("--legacy");
if (process.argv.includes("--legacy-invalid")) {
  fs.mkdirSync(path.dirname(legacyPath), { recursive: true });
  fs.writeFileSync(legacyPath, "{invalid");
  let warned = false;
  require("electron").dialog.showErrorBox = (_title, message) => {
    warned = message.includes(legacyPath);
  };
  const exit = process.exit;
  process.exit = code => {
    if (!warned || code !== 1) exit(1);
    assert.equal(fs.existsSync(config), false);
    assert.equal(fs.readFileSync(legacyPath, "utf8"), "{invalid");
    console.log("Unreadable legacy settings did not create a new profile");
    exit(0);
  };
  app.once("browser-window-created", () => app.exit(1));
}
if (legacy) {
  fs.mkdirSync(path.dirname(legacyPath));
  fs.writeFileSync(legacyPath, original);
  require("./dist_electron/src/main/cloud.js").requestCloud = async () => ({
    success: true, data: { statusCode: 100, body: { deviceList: [], infraredRemoteList: [] } },
  });
}
const readFile = fs.readFileSync;
let cloudCalls = 0;
let networkRequests = 0;
if (demo) {
  fs.writeFileSync(config, original);
  fs.readFileSync = function (file, ...args) {
    if (file === config) {
      console.error("Demo accessed the normal settings file");
      app.exit(1);
    }
    return readFile.call(this, file, ...args);
  };
  const updater = require("electron-updater").autoUpdater;
  updater.checkForUpdates = () => {
    // The real updater handles rejected checks. Fail the process directly.
    console.error("Unexpected update check in demo");
    app.exit(1);
  };
  const listeners = updater.listenerCount("checking-for-update");
  app.once("browser-window-created", () => {
    assert.equal(updater.listenerCount("checking-for-update"), listeners);
  });
  require("./dist_electron/src/main/cloud.js").requestCloud = async () => {
    cloudCalls++;
    return { success: false };
  };
}

app.whenReady().then(() => {
  session.defaultSession.webRequest.onBeforeRequest({ urls: ["http://*/*", "https://*/*"] },
    (_request, callback) => {
      networkRequests++;
      callback({ cancel: true });
    });
});

app.once("browser-window-created", (_event, win) => {
  win.hide();
  const web = win.webContents;
  web.once("did-fail-load", (_event, code, reason) => { console.error(code, reason); app.exit(1); });
  web.once("did-finish-load", async () => {
    try {
      assert.ok(web.getURL().startsWith("file:"));
      if (demo) {
        assert.notEqual(app.getPath("userData"), profile);
        assert.equal(app.getPath("sessionData"), app.getPath("userData"));
        for (let i = 0; i < 100; i++) {
          if (await web.executeJavaScript('document.querySelector("main")?.textContent.includes("Demo ·")')) break;
          await delay(100);
        }
        assert.match(await web.executeJavaScript('document.querySelector("main").textContent'), /Demo ·/);
        const results = await web.executeJavaScript(`Promise.all([
          window.switchBotBridge.getDevices(),
          window.switchBotBridge.getDeviceStatus("mock-plugMiniJp"),
          window.switchBotBridge.sendCommand("mock-plugMiniJp", "turnOn"),
          window.switchBotBridge.getScenes(),
          window.switchBotBridge.executeScene("scene-relax"),
          window.electronStore.set("language", "ja")
        ]).then(results => results.map(r => r.success))`);
        assert.deepEqual(results, [true, true, true, true, true, true]);
        assert.equal(await web.executeJavaScript("typeof window.autoUpdater"), "undefined");
        assert.equal(cloudCalls, 0);
        assert.equal(networkRequests, 0);
        // Closing the window normally flushes its bounds to the profile.
        win.close();
        assert.equal(readFile(config, "utf8"), original);
        console.log("Packaged demo isolation smoke test passed");
        return app.exit(0);
      }
      if (legacy) {
        const readConfig = () => JSON.parse(fs.readFileSync(config, "utf8"));
        for (let i = 0; i < 80 && !readConfig().protectedCredentials; i++) await delay(100);
        assert.ok(readConfig().protectedCredentials);
        assert.deepEqual(readConfig().pinnedEnvironmentDeviceIds, ["old"]);
        assert.equal(readConfig().apiToken, undefined);
        assert.equal(readConfig().apiSecret, undefined);
        assert.equal(readConfig().importLegacyCredentials, undefined);
        assert.equal(fs.readFileSync(legacyPath, "utf8"), original);
        assert.equal(await web.executeJavaScript("window.switchBotBridge.credentialStatus()"), "ready");
        assert.equal(await web.executeJavaScript("window.switchBotBridge.clearCredentials().then(r => r.success)"), true);
        assert.equal(await web.executeJavaScript("window.switchBotBridge.credentialStatus()"), "none");
        assert.equal(readConfig().protectedCredentials, undefined);
        assert.deepEqual(JSON.parse(fs.readFileSync(legacyPath, "utf8")), { pinnedEnvironmentDeviceId: "old" });
        console.log("Legacy settings migration and explicit credential removal passed");
        return app.exit(0);
      }
      for (let i = 0; i < 80; i++) {
        if (await web.executeJavaScript('document.querySelector("main")?.textContent.includes("API")')) break;
        await delay(100);
      }
      assert.equal(await web.executeJavaScript("window.switchBotBridge.hasCredentials()"), false);
      if (process.platform === "win32" || process.platform === "darwin") {
        assert.ok(await safeStorage.isAsyncEncryptionAvailable());
        const testData = "temporary offline test";
        const saved = await safeStorage.encryptStringAsync(testData);
        assert.equal((await safeStorage.decryptStringAsync(saved)).result, testData);
      }
      const prefs = await web.executeJavaScript("window.electronStore.getAll()");
      for (const key of ["apiToken", "apiSecret", "protectedCredentials"]) assert.equal(key in prefs, false);
      assert.equal(await web.executeJavaScript('typeof window.require'), "undefined");
      assert.match(await web.executeJavaScript('document.querySelector("main").textContent'), /API/);
      await web.executeJavaScript('Array.from(document.querySelectorAll("button")).find(b=>b.textContent==="Settings").click()');
      await delay(300);
      assert.equal(await web.executeJavaScript('document.querySelectorAll("input[type=password]").length'), 2);
      assert.equal(await web.executeJavaScript('window.autoUpdater.checkForUpdates()'), false);
      assert.equal(await web.executeJavaScript('window.autoUpdater.getState().then(value => value.phase)'), "error");
      assert.equal(await web.executeJavaScript('window.autoUpdater.installUpdate()'), false);
      assert.equal((await web.executeJavaScript('window.electronStore.set("pollingIntervalSeconds", 120)')).success, true);
      assert.equal(await web.executeJavaScript('window.electronStore.get("pollingIntervalSeconds")'), 120);
      clearTimeout(timeout);
      console.log("Electron offline smoke test passed");
      app.exit(0);
    } catch (error) {
      console.error(error);
      app.exit(1);
    }
  });
});
require("./dist_electron/src/main/main.js");
