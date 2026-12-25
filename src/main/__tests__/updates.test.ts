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
