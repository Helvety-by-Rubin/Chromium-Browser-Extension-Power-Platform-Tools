import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { renameSync, existsSync } from "node:fs";
import { extensionHtmlPlugin } from "./scripts/vite-extension-html-plugin.mjs";
import { extensionResolve } from "./scripts/vite-extension-resolve.mjs";

const repoRoot = fileURLToPath(new URL(".", import.meta.url));
const popupRoot = resolve(repoRoot, "src", "popup");

export default defineConfig({
  root: popupRoot,
  base: "./",
  resolve: extensionResolve(repoRoot),
  plugins: [
    react(),
    tailwindcss(),
    extensionHtmlPlugin(),
    {
      name: "rename-popup-html",
      closeBundle() {
        const from = resolve(repoRoot, "dist", "index.html");
        const to = resolve(repoRoot, "dist", "popup.html");
        if (existsSync(from)) {
          renameSync(from, to);
        }
      },
    },
  ],
  publicDir: false,
  build: {
    outDir: resolve(repoRoot, "dist"),
    emptyOutDir: false,
    assetsDir: "popup-assets",
    rolldownOptions: {
      input: resolve(popupRoot, "index.html"),
    },
  },
});
