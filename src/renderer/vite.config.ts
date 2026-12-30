import fs from "node:fs";
import path from "node:path";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

const target = process.env.BUILD_TARGET === "web" ? "web" : "electron";
const isWebBuild = target === "web";
const appMode = isWebBuild ? "mock" : process.env.VITE_APP_MODE ?? "";

const desktopMode = appMode === "mock" ? "mock" : "desktop";

export default defineConfig({
  define: {
    __VITE_APP_MODE__: JSON.stringify(appMode),
  },
  plugins: [
    react(),
    // Both modes must be explicit before Electron can open a settings store.
    !isWebBuild && {
      name: "desktop-mode",
      configureServer(server) {
        // Dev Vite and Electron can be launched from shells with different environments.
        server.httpServer?.once("listening", () => {
          const dir = path.resolve(server.config.root, "../../build");
          fs.mkdirSync(dir, { recursive: true });
          fs.writeFileSync(path.join(dir, "dev-app-mode"), JSON.stringify({ pid: process.pid, mode: desktopMode }));
        });
      },
      generateBundle() {
        this.emitFile({ type: "asset", fileName: "app-mode", source: desktopMode });
      },
    },
  ],
  base: isWebBuild ? "/" : "", // Empty base path for Electron packaging
  build: {
    outDir: isWebBuild ? "../../dist" : "../../dist_renderer", // Output directory relative to vite.config.ts
    emptyOutDir: true, // Clean the output directory before building
    assetsDir: "assets", // Directory for assets
    rollupOptions: {
      output: {
        manualChunks: {
          react: ["react", "react-dom/client", "react-redux"],
          components: ["@mui/material", "@mui/icons-material/Thermostat"],
          motion: ["framer-motion"],
        },
      },
    },
  },
});
