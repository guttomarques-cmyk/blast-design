import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, mkdirSync, mkdtempSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { execFileSync } from "node:child_process";

test("static headers restrict referrer leakage and cross-origin framing", () => {
  const headers = readFileSync(new URL("../public/_headers", import.meta.url), "utf8");
  assert.match(headers, /^\/\*\s*$/m);
  assert.match(headers, /^\s*Referrer-Policy: no-referrer$/m);
  assert.match(headers, /^\s*X-Content-Type-Options: nosniff$/m);
  assert.match(headers, /^\s*X-Frame-Options: SAMEORIGIN$/m);
  assert.match(headers, /frame-ancestors 'self'; base-uri 'self'/);
});
test("Cloudflare deployment metadata never becomes part of the offline precache", () => {
  const dir = mkdtempSync(join(tmpdir(), "bd-headers-"));
  try {
    const dist = join(dir, "dist"); mkdirSync(dist);
    for (const name of ["index.html", "fragmentacao.html", "biblioteca.html", "_headers", "_redirects"])
      writeFileSync(join(dist, name), "test");
    writeFileSync(join(dist, "sw.js"), readFileSync(new URL("../public/sw.js", import.meta.url)));
    execFileSync(process.execPath, [fileURLToPath(new URL("../scripts/prepare-offline.mjs", import.meta.url))], { cwd: dir });
    const sw = readFileSync(join(dist, "sw.js"), "utf8");
    const assets = JSON.parse(sw.match(/const CORE_ASSETS = (\[[^\n]*\]);/)[1]);
    assert.ok(assets.includes("/index.html") && assets.includes("/fragmentacao-embed.js") && assets.includes("/biblioteca"));
    assert.ok(!assets.includes("/_headers") && !assets.includes("/_redirects"));
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
