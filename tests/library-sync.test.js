import test from "node:test";
import assert from "node:assert/strict";
import {libraryRemoteRow,mergeLibraryRecords,persistLibraryChange} from "../src/library-sync.js";
import {OFFLINE_QUEUE_KEY} from "../src/record-integrity.js";
const item={id:"item-1",_id:"client-only",name:"Perfil",entry_type:"profile",category:"geologia",payload:{source:"fixture"},revision:1,is_active:true,revision_history:[]};
const key="library-owner";
function storage(seed={},fail=false){
 const values={...seed};
 return {values,async updateItems(keys,change){const result=change(Object.fromEntries(keys.map(k=>[k,values[k]??null])));if(fail)throw Error("quota");Object.assign(values,result);}};
}
test("cloud payload is owner-bound and has no client-only or unknown columns",()=>{
 const row=libraryRemoteRow({...item,owner_id:"other",extra:true},"owner");
 assert.equal(row.owner_id,"owner");
 assert.equal(row.id,item.id);
 assert(!("_id" in row));assert(!("extra" in row));
});
test("pending revision wins over a stale remote row and legacy archive remains inactive",()=>{
 const remote=[item,{id:"old",is_active:true}];
 const pending=[{entity:"engineering-library",id:item.id,action:"upsert",data:{...item,revision:2}},{entity:"engineering-library",id:"old",action:"delete"}];
 const result=mergeLibraryRecords(remote,[],pending);
 assert.equal(result[0].revision,2);assert.equal(result[1].is_active,false);
});
test("local entry and pending operation are written together; archive before first sync stays inactive",async()=>{
 const db=storage();
 await persistLibraryChange({storage:db,recordKey:key,ownerId:"owner",item});
 await persistLibraryChange({storage:db,recordKey:key,ownerId:"owner",item,archive:true});
 const rows=JSON.parse(db.values[key]),queue=JSON.parse(db.values[OFFLINE_QUEUE_KEY]);
 assert.equal(rows.length,1);assert.equal(rows[0].is_active,false);
 assert.equal(queue.length,1);assert.equal(queue[0].action,"upsert");assert.equal(queue[0].data.is_active,false);
 assert.equal(queue[0].ownerId,"owner");
});
test("failed durable save does not return success; demo never queues",async()=>{
 const failed=storage({},true);
 await assert.rejects(persistLibraryChange({storage:failed,recordKey:key,ownerId:"owner",item}),/quota/);
 assert.deepEqual(failed.values,{});
 const demo=storage();
 const result=await persistLibraryChange({storage:demo,recordKey:key,ownerId:"demo",item,demo:true});
 assert.equal(result.localOnly,true);assert.equal(demo.values[OFFLINE_QUEUE_KEY],undefined);
});
