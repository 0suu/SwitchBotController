import type { Rectangle } from "electron";

export function restoreBounds(saved: Rectangle | undefined, workAreas: Rectangle[]) {
  const fallback = { width: 1000, height: 700 };
  if (!saved || ![saved.x, saved.y, saved.width, saved.height].every(Number.isSafeInteger) ||
      saved.width < 320 || saved.height < 240) return fallback;

  const area = workAreas.find(({ x, y, width, height }) =>
    Math.min(x + width, saved.x + saved.width) - Math.max(x, saved.x) >= 100 &&
    saved.y >= y && saved.y < y + height - 40);
  if (!area) return fallback;

  const width = Math.min(saved.width, area.width);
  const height = Math.min(saved.height, area.height);
  return {
    width, height,
    x: Math.max(area.x, Math.min(saved.x, area.x + area.width - width)),
    y: Math.max(area.y, Math.min(saved.y, area.y + area.height - height)),
  };
}
