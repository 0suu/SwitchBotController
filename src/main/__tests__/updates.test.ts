/** @jest-environment node */
import { createUpdates } from "../updates";

it("does not restart a signed Mac before Squirrel is ready", () => {
  const updates = createUpdates("native-mac", jest.fn());
  const restart = jest.fn();
  updates.available("2");
  updates.downloaded("2");
  expect(updates.install(restart)).toBe(false);
  expect(updates.state().phase).toBe("verifying");
  updates.nativeReady();
  expect(updates.state()).toEqual({ phase: "ready", version: "2" });
  expect(updates.install(restart)).toBe(true);
  expect(updates.install(restart)).toBe(false);
  expect(restart).toHaveBeenCalledTimes(1);
});

it("clears a stale restart button after a download or verification error", () => {
  const updates = createUpdates("automatic", jest.fn());
  updates.available("2");
  updates.downloaded("2");
  expect(updates.state().phase).toBe("ready");
  updates.error();
  updates.progress(95);
  updates.downloaded("2");
  expect(updates.state().phase).toBe("error");
  expect(updates.install(jest.fn())).toBe(false);
});

it("offers downloads only on ad-hoc macOS builds", () => {
  const updates = createUpdates("manual", jest.fn());
  updates.available("2");
  updates.downloaded("2");
  updates.nativeReady();
  expect(updates.state()).toEqual({ phase: "manual", version: "2" });
  expect(updates.install(jest.fn())).toBe(false);
});

it("allows a new check after a failed install", () => {
  const updates = createUpdates("automatic", jest.fn());
  updates.available("2");
  updates.downloaded("2");
  expect(updates.install(() => { throw Error("failed"); })).toBe(false);
  expect(updates.canCheck()).toBe(true);
});

it("handles a rejected automatic download without overwriting a later retry", async () => {
  const sent = jest.fn();
  const updates = createUpdates("automatic", sent);
  let failDownload!: (error: Error) => void;
  const downloadPromise = new Promise<string[]>((_, reject) => { failDownload = reject; });
  expect(await updates.check(async () => {
    updates.available("2");
    return { downloadPromise };
  })).toBe(true);
  expect(await updates.check(async () => null)).toBe(false);
  updates.error();
  expect(updates.state().phase).toBe("error");
  expect(await updates.check(async () => {
    updates.noUpdate();
    return { downloadPromise: null };
  })).toBe(true);
  failDownload(new Error("connection lost"));
  await new Promise(resolve => setImmediate(resolve));
  expect(updates.state().phase).toBe("current");
  expect(sent.mock.calls.filter(([state]) => state.phase === "error")).toHaveLength(1);
});

it("allows a retry after a check fails or returns no result", async () => {
  const updates = createUpdates("automatic", jest.fn());
  expect(await updates.check(async () => { throw Error("offline"); })).toBe(false);
  expect(updates.state().phase).toBe("error");
  expect(await updates.check(async () => null)).toBe(false);
  expect(updates.canCheck()).toBe(true);
});

it("recovers from a rejected download even without an error event", async () => {
  const updates = createUpdates("automatic", jest.fn());
  await updates.check(async () => {
    updates.available("2");
    return { downloadPromise: Promise.reject(new Error("cancelled")) };
  });
  expect(updates.state().phase).toBe("error");
  expect(updates.canCheck()).toBe(true);
});

it.each(["rejected", "empty"])("ignores an earlier %s check after retry has started", async outcome => {
  const updates = createUpdates("automatic", jest.fn());
  let finish!: () => void;
  const first = updates.check(() => new Promise((resolve, reject) => {
    finish = () => outcome === "rejected" ? reject(Error("offline")) : resolve(null);
  }));
  updates.error();
  await updates.check(async () => {
    updates.available("2");
    return {};
  });
  finish();
  expect(await first).toBe(false);
  updates.progress(25);
  expect(updates.state()).toMatchObject({ phase: "downloading", percent: 25 });
});
