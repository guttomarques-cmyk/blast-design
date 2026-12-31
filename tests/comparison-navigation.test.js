import test from "node:test";
import assert from "node:assert/strict";
import {comparisonEntryProject} from "../src/comparison-navigation.js";
import {archiveProject} from "../src/project-profile.js";
const a={_id:"a",nome:"Projeto A"},b={_id:"b",nome:"Projeto B"};
test("comparison preserves the explicitly selected project, even with multiple projects",()=>{
 assert.equal(comparisonEntryProject([a,b],"b"),b);
 assert.equal(comparisonEntryProject([a,b],"unknown"),null);
});
test("comparison opens the only active project but never guesses among several",()=>{
 assert.equal(comparisonEntryProject([a]),a);
 assert.equal(comparisonEntryProject([a,b]),null);
 assert.equal(comparisonEntryProject([]),null);
 const archived=archiveProject(b,true);
 assert.equal(comparisonEntryProject([a,archived]),a);
 assert.equal(comparisonEntryProject([archived]),null);
 assert.equal(comparisonEntryProject([a,archived],"b"),archived);
});
