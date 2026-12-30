import { readdir, readFile, writeFile } from "node:fs/promises";
import { join, relative, sep } from "node:path";
import { createHash } from "node:crypto";

const root = "dist";
async function list(dir) {
  const entries = await readdir(dir, {withFileTypes:true});
  return (await Promise.all(entries.map(entry => {
    const path = join(dir, entry.name);
    return entry.isDirectory() ? list(path) : path;
  }))).flat();
}
// Empacota o HTML já transformado pelo Vite, com suas referências aos
// chunks finais. A interface principal monta esse documento localmente.
const fragmentationHtml=await readFile(join(root,"fragmentacao.html"),"utf8");
await writeFile(join(root,"fragmentacao-embed.js"),"export default "+JSON.stringify(fragmentationHtml)+";\n");
const files = (await list(root)).filter(path => path !== join(root, "sw.js")).sort();
const hash = createHash("sha256");
for (const path of files) {
  hash.update(relative(root,path));
  hash.update(await readFile(path));
}
const workerPath = join(root,"sw.js");
const source = await readFile(workerPath,"utf8");
hash.update(source);
// Cloudflare config and the online-only contracting document are not precached.
const assets = ["/", ...files.filter(path => !["_headers", "_redirects", "contratacao.html"].includes(relative(root,path))).map(path => "/" + relative(root,path).split(sep).join("/"))];
// Cloudflare Pages strips .html from these public documents. Cache clean routes too.
for(const route of ["/biblioteca","/planos","/fragmentacao"])if(assets.includes(route+".html"))assets.push(route);
const built = source
  .replace('const CACHE_NAME = "blast-design-pwa-dev";', 'const CACHE_NAME = "blast-design-pwa-' + hash.digest("hex").slice(0,20) + '";')
  .replace(/const CORE_ASSETS = \[[^\n]*\];/, "const CORE_ASSETS = " + JSON.stringify(assets) + ";");
if (built === source || built.includes("blast-design-pwa-dev")) throw new Error("Não foi possível preparar o cache offline.");
await writeFile(workerPath,built);
console.log("Cache offline preparado: " + assets.length + " arquivos.");

