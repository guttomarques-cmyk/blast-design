// Isolated browser smoke test; no live credentials and no production data.
import {readFile} from "node:fs/promises";
import http from "node:http";
import assert from "node:assert/strict";
import {chromium} from "playwright";
const source=path=>readFile(new URL("../"+path,import.meta.url),"utf8");
const assets=new Map([
 ["/geologia.html",["text/html",(await source("geologia.html")).replace("</head>",'<link rel="stylesheet" href="/src/geology-archive.css"></head>')]],
 ["/src/geology-archive.css",["text/css",await source("src/geology-archive.css")]],
 ["/src/geology-archive-store.js",["application/javascript",await source("src/geology-archive-store.js")]],
 ["/src/geology-archive.js",["application/javascript",(await source("src/geology-archive.js")).replace('import "./geology-archive.css";',"").replace('from "./supabase.js"','from "./auth-mock.js"')]],
 ["/src/auth-mock.js",["application/javascript",`const session=()=>{const id=sessionStorage.getItem("test-user");return id?{user:{id,email_confirmed_at:id==="unconfirmed"?null:"2027-01-01T00:00:00Z"}}:null};let fn;export const supabase={auth:{onAuthStateChange:callback=>{fn=callback},getSession:async()=>({data:{session:session()}}),getUser:async()=>({data:{user:session()?.user}})}};window.testSignOut=()=>{sessionStorage.removeItem("test-user");fn("SIGNED_OUT",null)};`]]
]);
const server=http.createServer((req,res)=>{const asset=assets.get(req.url);if(!asset){res.writeHead(404);return res.end();}res.writeHead(200,{"content-type":asset[0]});res.end(asset[1]);});
await new Promise(resolve=>server.listen(0,"127.0.0.1",resolve));
let browser;
try {
 browser=await chromium.launch({headless:true});
 const page=await browser.newPage({viewport:{width:390,height:844}});
 await page.goto("http://127.0.0.1:"+server.address().port+"/geologia.html");
 await page.evaluate(()=>sessionStorage.setItem("test-user","unconfirmed"));await page.reload();await page.getByText("Não foi possível validar uma sessão com e-mail confirmado.").waitFor();assert.equal(await page.locator("#workspace").isVisible(),false);
 await page.evaluate(()=>sessionStorage.setItem("test-user","alpha"));await page.reload();await page.locator("#workspace").waitFor({state:"visible"});
 await page.locator("#title").fill("Visita de campo");await page.locator("#location").fill("São José");await page.locator("#author").fill("Ana");await page.locator("#notes").fill("Registro de demonstração");
 const png=Buffer.from(await page.evaluate(()=>{const c=document.createElement("canvas");c.width=20;c.height=20;c.getContext("2d").fillRect(0,0,20,20);return c.toDataURL("image/png").split(",")[1];}),"base64");
 await page.locator("#gallery").setInputFiles({name:"foto.png",mimeType:"image/png",buffer:png});await page.locator("#photos img").waitFor();
 await page.locator("#save").click();await page.getByText("Registro salvo neste dispositivo.").waitFor();
 assert.equal(await page.locator("#records h3").count(),1);
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
 await page.reload();await page.locator("#records h3").waitFor();await page.locator("#search").fill("sao jose");assert.equal(await page.locator("#records h3").count(),1);
 await page.getByRole("button",{name:"Abrir"}).click();assert.equal(await page.locator("#photos img").count(),1);
 await page.evaluate(()=>window.print=()=>{window.printed=true});await page.locator("#print").click();await page.waitForFunction(()=>window.printed===true);
 assert.equal(await page.locator("#report img").count(),1);
 await page.evaluate(()=>window.testSignOut());await page.locator("#workspace").waitFor({state:"hidden"});assert.equal(await page.locator("#records h3").count(),0);assert.equal(await page.locator("#report img").count(),0);
 await page.evaluate(()=>sessionStorage.setItem("test-user","beta"));await page.reload();await page.locator("#workspace").waitFor({state:"visible"});assert.equal(await page.locator("#records h3").count(),0);
 await page.evaluate(()=>sessionStorage.setItem("test-user","alpha"));await page.reload();await page.locator("#records h3").waitFor();page.on("dialog",dialog=>dialog.accept());await page.getByRole("button",{name:"Excluir"}).click();await page.getByText("Registro excluído.").waitFor();assert.equal(await page.locator("#records h3").count(),0);
 console.log("Geology archive: mobile layout, photo, save, reload, search, print, sign-out, account isolation and deletion.");
}finally{await browser?.close();await new Promise(resolve=>server.close(resolve));}
