/** @jest-environment node */
import { restoreBounds } from "../bounds";

it("keeps an accessible window on a secondary display, including negative origins", () => {
  const left = { x: -1920, y: 0, width: 1920, height: 1040 };
  const window = { x: -1700, y: 100, width: 800, height: 600 };
  expect(restoreBounds(window, [left])).toEqual(window);
  expect(restoreBounds({ ...window, height: 1200 }, [left])).toEqual({ ...window, height: 1040, y: 0 });
});

it("discards invalid sizes and a saved position on a disconnected display", () => {
  const primary = { x: 0, y: 0, width: 1920, height: 1040 };
  for (const saved of [undefined, { ...primary, x: -2100 }, { ...primary, y: -200 }, { ...primary, width: -5 }]) {
    expect(restoreBounds(saved, [primary])).toEqual({ width: 1000, height: 700 });
  }
});
