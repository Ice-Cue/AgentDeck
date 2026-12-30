import { readdir, readFile, writeFile } from "node:fs/promises";
import { resolve, join } from "node:path";
import { promisify } from "node:util";
import { brotliCompress, constants, gzip } from "node:zlib";
import react from "@vitejs/plugin-react";
import { defineConfig, type Plugin } from "vite";

// Dateien des Builds zusätzlich als .br und .gz ablegen; der Server liefert sie fertig aus (preCompressed in app.ts)
function precompress(): Plugin {
  let outDir = "";
  return {
    name: "agentdeck-precompress",
    apply: "build",
    configResolved(c) {
      outDir = resolve(c.root, c.build.outDir);
    },
    async closeBundle() {
      const dir = join(outDir, "assets");
      const files = (await readdir(dir)).filter((f) => /\.(js|css|svg|json|wasm)$/.test(f));
      const one = async (f: string) => {
        const data = await readFile(join(dir, f));
        if (data.length < 1024) return;
        const br = await promisify(brotliCompress)(data, { params: { [constants.BROTLI_PARAM_QUALITY]: 11, [constants.BROTLI_PARAM_SIZE_HINT]: data.length } });
        const gz = await promisify(gzip)(data, { level: 9 });
        await Promise.all([writeFile(join(dir, `${f}.br`), br), writeFile(join(dir, `${f}.gz`), gz)]);
      };
      // vier gleichzeitig: schnell genug, ohne eine kleine VM oder den Raspberry Pi voll auszulasten
      const queue = [...files];
      await Promise.all(Array.from({ length: 4 }, async () => { for (let f = queue.pop(); f; f = queue.pop()) await one(f); }));
    },
  };
}

export default defineConfig({
  plugins: [react(), precompress()],
  build: {
    outDir: "dist",
    emptyOutDir: true,
    sourcemap: false,
    rolldownOptions: {
      output: {
        // Große Bibliotheken einzeln: Sie ändern sich selten und bleiben so über AgentDeck-Updates hinweg im Browser-Cache
        codeSplitting: {
          groups: [
            { name: "react", test: /node_modules[\\/](react|react-dom|scheduler)[\\/]/ },
            { name: "dockview", test: /node_modules[\\/]dockview/ },
            { name: "xterm", test: /node_modules[\\/]@xterm[\\/]/ },
          ],
        },
      },
    },
  },
  server: {
    port: 5173,
    proxy: {
      "/api": "http://127.0.0.1:8420",
      "/ws": { target: "ws://127.0.0.1:8420", ws: true },
    },
  },
});
