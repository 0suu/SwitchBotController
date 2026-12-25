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
delete process.env.NODE_ENV;
const timeout = setTimeout(() => { console.error("Electron smoke test timed out"); app.exit(1); }, 25000);

app.whenReady().then(() => {
  session.defaultSession.webRequest.onBeforeRequest({ urls: ["http://*/*", "https://*/*"] },
    (_request, callback) => callback({ cancel: true }));
});

app.once("browser-window-created", (_event, win) => {
  win.hide();
  const web = win.webContents;
  web.once("did-fail-load", (_event, code, reason) => { console.error(code, reason); app.exit(1); });
  web.once("did-finish-load", async () => {
    try {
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
