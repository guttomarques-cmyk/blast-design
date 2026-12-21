import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {clientProjectPermission,canDownloadProjectFile,normalizeOperationalSummary,hasConflictingOperationalLink} from "../src/portal-access.js";
const project={id:"p",company_id:"c",published:true,allow_downloads:true};
const profile={user_id:"u",role:"client",company_id:"c",active:true};
const company={id:"c",active:true};
const grant={project_id:"p",user_id:"u",can_view:true,can_download:true};
const file={project_id:"p",downloadable:true};
test("client with matching active company and personal authorization sees published project",()=>assert.deepEqual(clientProjectPermission(project,profile,[grant],company),grant));
test("deny missing, wrong user or project, cross-company, inactive or unpublished",()=>{
 for(const [p,r,a,c] of [
 [project,profile,[],company],[project,profile,[{...grant,user_id:"other"}],company],
 [project,profile,[{...grant,project_id:"other"}],company],[project,profile,[{...grant,can_view:false}],company],
 [{...project,company_id:"other"},profile,[grant],company],[project,{...profile,active:false},[grant],company],
 [project,profile,[grant],{...company,active:false}],[project,profile,[grant],{...company,id:"other"}],
 [{...project,published:false},profile,[grant],company],[project,{...profile,role:"admin"},[grant],company]
 ]) assert.equal(clientProjectPermission(p,r,a,c),null);
});
test("download requires all project, personal and file flags",()=>{
 assert.equal(canDownloadProjectFile(project,grant,file),true);
 for(const [p,g,f] of [[{...project,published:false},grant,file],[{...project,allow_downloads:false},grant,file],
 [project,{...grant,can_view:false},file],[project,{...grant,can_download:false},file],
 [project,{...grant,project_id:"other"},file],[project,grant,{...file,downloadable:false}],[project,grant,{...file,project_id:"other"}],[project,null,file]])
 assert.equal(canDownloadProjectFile(p,g,f),false);
});
test("operational summary drops private content and unrecognized categories",()=>{
 assert.deepEqual(normalizeOperationalSummary([
 {module:"Bancadas",record_count:"3",last_recorded_at:"2026-12-21T00:00:00Z",payload:{private:"secret"}},
 {module:"Equipe",record_count:2},{module:"Engenharia Inteligente",record_count:2},
 {module:"Perfuração",record_count:0},{module:"Carregamento",record_count:-1},
 {module:"Projeto Visual 2D e 3D",record_count:1.5}
 ]),[{module:"Bancadas",count:3,lastRecordedAt:"2026-12-21T00:00:00.000Z"}]);
});
test("cross-company links blocked without blocking same-company links",()=>{
 const projects=[{id:"p",operational_project_id:"o",company_id:"c"}];
 assert.equal(hasConflictingOperationalLink(projects,"o","other"),true);
 assert.equal(hasConflictingOperationalLink(projects,"o","c"),false);
 assert.equal(hasConflictingOperationalLink(projects,"o","other","p"),false);
 assert.equal(hasConflictingOperationalLink(projects,"different","other"),false);
});
test("client renderer uses summary RPC and authenticated download with no raw-record fallback",()=>{
 const source=readFileSync(new URL("../src/portal.js",import.meta.url),"utf8").split("async function renderClient(")[1];
 assert.match(source,/\.rpc\("bd_client_operational_summary"/);
 assert.match(source,/\.download\(f\.storage_path\)/);
 assert.doesNotMatch(source,/\.from\("bd_operational_records"\)|createSignedUrl/);
});
test("migration removes broad read, scopes aggregates and retains file controls",()=>{
 const sql=readFileSync(new URL("../supabase/portal-client-access-hardening.sql",import.meta.url),"utf8");
 assert.match(sql,/drop policy if exists "Clients can read shared operational records"/i);
 assert.match(sql,/returns table\(module text, record_count bigint, last_recorded_at timestamptz\)/i);
 assert.match(sql,/r\.owner_id = base\.owner_id/);
 assert.match(sql,/a\.can_download = true/);
 assert.match(sql,/c\.active = true/);
 assert.match(sql,/b\.public = false/);
 assert.match(sql,/revoke all on function public\.bd_client_operational_summary\(uuid\) from public, anon/i);
 assert.doesNotMatch(sql,/\b(delete from|truncate|drop table)\b/i);
});
