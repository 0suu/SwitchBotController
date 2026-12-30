import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

const target = process.env.BUILD_TARGET === "web" ? "web" : "electron";
const isWebBuild = target === "web";
const appMode = isWebBuild ? "mock" : process.env.VITE_APP_MODE ?? "";

export default defineConfig({
  define: {
    __VITE_APP_MODE__: JSON.stringify(appMode),
  },
  plugins: [
    react(),
    // Electron must know the bundled renderer is a demo before it creates a window.
    !isWebBuild && appMode === "mock" && {
      name: "desktop-demo",
      generateBundle() {
        this.emitFile({ type: "asset", fileName: "demo.flag", source: "mock" });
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
