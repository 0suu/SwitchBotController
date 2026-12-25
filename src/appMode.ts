declare const __VITE_APP_MODE__: string | undefined;

// Vite replaces this constant at build time so desktop bundles can omit the demo.
export const isMockMode = typeof __VITE_APP_MODE__ === "string"
  ? __VITE_APP_MODE__ === "mock"
  : typeof process !== "undefined" && process.env?.VITE_APP_MODE === "mock";
