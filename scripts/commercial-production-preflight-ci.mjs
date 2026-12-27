// Disposable synthetic CI only; never connect to a production database.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';

const source=readFileSync(new URL('../supabase/commercial-production-preflight.sql',import.meta.url),'utf8');
const map={
  "bd_companies": "fixture_companies",
  "bd_profiles": "fixture_profiles",
  "bd_portal_projects": "fixture_portal",
  "bd_operational_records": "fixture_records",
  "bd_croqui_documents": "fixture_documents",
  "bd_engineering_library": "fixture_library"
};
const fixtures=`fixture_companies(id,active) as (values ('a',true),('b',true),('c',false)),
fixture_profiles(user_id,company_id,active) as (values ('admin',null::text,true),('a-owner','a',true),('b-owner','b',true),('inactive-owner','b',false),('invalid-company-owner','c',true)),
fixture_portal(operational_project_id,company_id) as (values ('p-a','a'),('p-conflict','b'),('p-multi','a'),('p-multi','b'),('p-bad','c'),('p-null',null::text),(null::text,'a')),
fixture_records(owner_id,project_id) as (values ('admin','unlinked'),('a-owner','p-a'),('a-owner','p-conflict'),('admin','p-multi'),('admin','p-bad'),('admin','p-null'),('unknown','unlinked'),('inactive-owner','p-a')),
fixture_documents(owner_id,project_id) as (values ('admin','p-a'),('invalid-company-owner','other')),
fixture_library(owner_id,project_id) as (values ('b-owner',null::text)),
`;
function execute(fixtureSql) {
  const query=source.replace('with inventory as (','with '+fixtureSql+'inventory as (')
    .replace(/public\.(bd_[a-z_]+)/g,(_,name)=>{
      assert.ok(map[name], 'unexpected source: '+name);
      return map[name];
    });
  assert.ok(!/\bpublic\.bd_/.test(query), 'real source remained in synthetic test');
  const result=spawnSync('psql',['-X','-h','127.0.0.1','-U','postgres','-d','blast_synthetic','-A','-t','-v','ON_ERROR_STOP=1'],
    {input:query,encoding:'utf8'});
  assert.equal(result.status,0,result.stderr||String(result.error||'psql failed'));
  return JSON.parse(result.stdout.trim());
}
const expected={legacyRows:11,invalidOwner:2,conflicts:2,invalidCompany:3,unlinked:1,
 candidateReviewRequired:3,portalProjectsWithoutOperationalLink:1,activeCompanies:2,
 legacyReviewRequired:true,automaticAssignmentPermitted:false,operationalAccessGranted:false,productionReady:false};
assert.deepEqual(execute(fixtures),expected);
const empty=fixtures
 .replace(/fixture_records\(owner_id,project_id\) as \(values .*\),/,'fixture_records(owner_id,project_id) as (select null::text,null::text where false),')
 .replace(/fixture_documents\(owner_id,project_id\) as \(values .*\),/,'fixture_documents(owner_id,project_id) as (select null::text,null::text where false),')
 .replace(/fixture_library\(owner_id,project_id\) as \(values .*\),/,'fixture_library(owner_id,project_id) as (select null::text,null::text where false),');
assert.deepEqual(execute(empty),{...expected,legacyRows:0,invalidOwner:0,conflicts:0,invalidCompany:0,unlinked:0,candidateReviewRequired:0,legacyReviewRequired:false});
console.log('Commercial production preflight: populated and empty synthetic fixtures passed; no access granted.');
