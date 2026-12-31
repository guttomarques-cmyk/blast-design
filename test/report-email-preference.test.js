import test from "node:test";
import assert from "node:assert/strict";
import {latestReportEmail} from "../src/report-email-preference.js";
test("new account and missing preference never inherit a destination",()=>{
 for(const records of [undefined,null,[],[{}]])assert.equal(latestReportEmail(records),"");
});
test("use only this account's explicitly saved latest preference and honor removal",()=>{
 const records=[{emailRelatorios:"old@example.invalid"},{observacoes:"Other field"},{emailRelatorios:" new@example.invalid "}];
 assert.equal(latestReportEmail(records),"new@example.invalid");
 assert.equal(latestReportEmail([...records,{emailRelatorios:""}]),"");
 assert.equal(latestReportEmail([...records,{emailRelatorios:null}]),"");
 assert.equal(records[0].emailRelatorios,"old@example.invalid");
});
