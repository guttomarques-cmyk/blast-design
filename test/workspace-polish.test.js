import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {setupWorkspaceShell} from "../src/workspace-shell.js";
function el(initial={}){const attributes=new Map(Object.entries(initial)),handlers={};return {hidden:true,attributes,handlers,hasAttribute:k=>attributes.has(k),setAttribute:(k,v)=>attributes.set(k,v),getAttribute:k=>attributes.get(k),toggleAttribute:(k,v)=>v?attributes.set(k,""):attributes.delete(k),addEventListener:(k,f)=>{handlers[k]=f},focus(){this.focused=true}};}
test("menu móvel abre, fecha por seleção e Escape, e volta a aparecer no desktop",()=>{
 const sidebar=el(),toggle=el(),menu=el(),skip=el(),main=el(),media={matches:true,addEventListener(k,f){this.change=f}};
 const doc={querySelector:s=>s===".bd-sidebar"?sidebar:skip,getElementById:id=>({"bd-mobile-menu":toggle,"bd-sidebar-menu":menu,"bd-main-content":main})[id]};
 const win={matchMedia:()=>media,addEventListener(){}};
 setupWorkspaceShell(doc,win);
 assert.equal(toggle.hidden,false);assert.equal(toggle.getAttribute("aria-expanded"),"false");
 toggle.handlers.click();assert.equal(toggle.getAttribute("aria-expanded"),"true");
 menu.handlers.click({target:{closest:()=>true}});assert.equal(toggle.getAttribute("aria-expanded"),"false");
 toggle.handlers.click();sidebar.handlers.keydown({key:"Escape"});assert.equal(toggle.getAttribute("aria-expanded"),"false");assert.equal(toggle.focused,true);
 skip.handlers.click({preventDefault(){}});assert.equal(main.focused,true);
 media.matches=false;media.change();assert.equal(toggle.getAttribute("aria-expanded"),"true");
 media.matches=true;media.change();assert.equal(toggle.getAttribute("aria-expanded"),"false");
});
test("installation presentation stays identical in both entrypoints",()=>{
 const source=readFileSync(new URL("../public/pwa.js",import.meta.url),"utf8");
 assert.equal(source,readFileSync(new URL("../pwa.js",import.meta.url),"utf8"));
 assert.doesNotMatch(source,/position:fixed/);
 assert.match(source,/bd-install-slot/);
});
