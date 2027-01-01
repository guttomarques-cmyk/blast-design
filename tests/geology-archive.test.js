import test from "node:test";
import assert from "node:assert/strict";
import {validRecord,recordMatches} from "../src/geology-archive-store.js";
test("draft needs title and date",()=>{
 assert.equal(validRecord({title:"Foto de campo",date:"2027-01-01",review:"draft"}),true);
 assert.equal(validRecord({title:"",date:"2027-01-01",review:"draft"}),false);
 assert.equal(validRecord({title:"Foto",date:"",review:"draft"}),false);
});
test("review marker requires a named reviewer and source document",()=>{
 const record={title:"Visita",date:"2027-01-01",review:"reviewed",reviewer:"Responsável"};
 assert.equal(validRecord(record),false);
 assert.equal(validRecord({...record,reference:"Registro 123"}),true);
});
test("case and accent insensitive search",()=>{
 const record={title:"Visita",location:"São José",author:"Ana"};
 assert.equal(recordMatches(record,"sao jose"),true);
 assert.equal(recordMatches(record,"ANA"),true);
 assert.equal(recordMatches(record,"Recife"),false);
});