import { createHash } from "node:crypto";
import { readFile, readdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

// Vinext has a separate multi-environment build. Stamp its generated public worker too.
const directory = fileURLToPath(new URL("../dist/client/", import.meta.url));
const hash = createHash("sha256");
async function visit(dir) {
  for (const entry of (await readdir(dir, { withFileTypes: true })).sort((a, b) => a.name.localeCompare(b.name))) {
    const file = path.join(dir, entry.name);
    if (entry.isDirectory()) await visit(file);
    else if (entry.name !== "sw.js") hash.update(path.relative(directory, file)).update(await readFile(file));
  }
}
await visit(directory);
const worker = await readFile(new URL("../public/sw.js", import.meta.url), "utf8");
await writeFile(path.join(directory, "sw.js"), worker.replace("__ANXIN_BUILD__", hash.digest("hex").slice(0, 20)));
