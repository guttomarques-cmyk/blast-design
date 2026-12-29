import test from "node:test";
import assert from "node:assert/strict";
import {teamRoster,attendanceRows,attendanceRecord,snapshotStaff} from "../src/team-attendance.js";
import {moduleSectionHtml,moduleRecordHtml} from "../src/module-report.js";
import {scopedRecords} from "../src/workspace-navigation.js";

const staff=[{_id:"s1",nome:"Presente A",funcao:"Técnico",documentoIdentificacao:"DOC-TESTE"},{_id:"s2",nome:"Ausente B",funcao:"Auxiliar"},{_id:"s3",nome:"Presente C",funcao:"Auxiliar"}];
const first=attendanceRecord({id:"a1",projectId:"p1",date:"2026-12-28",operation:"Evento A",staff:[staff[0],staff[2]],now:"2026-12-28T12:00:00Z"});
const second=attendanceRecord({id:"a2",projectId:"p2",date:"2026-12-28",operation:"Evento B",staff:[staff[1]],now:"2026-12-28T13:00:00Z"});

test("directory and presence records remain independent, with a snapshot of only marked people",()=>{
 assert.deepEqual(teamRoster([...staff,first,second]),staff);
 assert.deepEqual(first.presentes,[{id:"s1",nome:"Presente A",funcao:"Técnico"},{id:"s3",nome:"Presente C",funcao:"Auxiliar"}]);
 assert.equal(snapshotStaff([staff[0],staff[0]]).length,1);
 assert(!JSON.stringify(first).includes("DOC-TESTE"));
 assert.deepEqual(attendanceRows([...staff,first,second],"a1"),[first]);
});
test("selected project attendance excludes another project, even when its employee is in the shared roster",()=>{
 const scoped=scopedRecords([...staff,first,second],"p1",[{_id:"p1",nome:"Projeto A"},{_id:"p2",nome:"Projeto B"}],"Equipe");
 assert.deepEqual(attendanceRows(scoped),[first]);
 const html=moduleSectionHtml({name:"Equipe",records:[...staff,...scoped]});
 assert(html.includes("Presente A"));assert(html.includes("Presente C"));
 assert(!html.includes("Ausente B"));assert(!html.includes("Evento B"));assert(!html.includes("DOC-TESTE"));
});
test("a roster with no attendance must never emit names, and zero presence is explicit",()=>{
 const html=moduleSectionHtml({name:"Equipe",records:staff});
 assert(html.includes("Nenhuma presença registrada"));assert(!html.includes("Presente A"));
 assert.equal(moduleRecordHtml("Equipe",staff[0]),"");
 const zero=attendanceRecord({id:"z",projectId:"p1",date:"2026-12-28",operation:"Evento vazio",staff:[],now:"2026-12-28T12:00:00Z"});
 assert(moduleRecordHtml("Equipe",zero).includes("Nenhum funcionário marcado como presente"));
});
