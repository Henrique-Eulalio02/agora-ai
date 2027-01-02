import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: {
    alias: {
      "/vendor/marked.js": "marked",
      "/vendor/parse5.js": "parse5",
      "/vendor/saxes.js": "saxes",
      "/vendor/prosemirror.js": fileURLToPath(new URL("src/servidor/prosemirror.ts", import.meta.url)),
    },
  },
});
