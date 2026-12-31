// The library uses its own table, but the same durable offline queue as the
// other records. The client-only ID must never be sent as a SQL column.
import {OFFLINE_QUEUE_KEY,makePendingOperation,parseRecordList,replacePendingOperation} from "./record-integrity.js";
export const LIBRARY_MODULE="Biblioteca Engenharia";
const columns=["id","project_id","entry_type","category","name","description","payload","source","revision","revision_history","is_active","created_at","updated_at"];
export const libraryColumns=columns.join(",");
export function libraryRemoteRow(item,ownerId){
 if(!ownerId||typeof item?.id!=="string"||!item.id)throw new Error("Item ou sessão da biblioteca inválido.");
 return {...Object.fromEntries(columns.filter(key=>Object.hasOwn(item,key)).map(key=>[key,item[key]])),owner_id:ownerId};
}
export function mergeLibraryRecords(remote,local,pending){
 const items=new Map();
 for(const item of local)if(item?.id)items.set(item.id,item);
 for(const row of remote)if(row?.id)items.set(row.id,{...row,_id:row.id,revision_history:Array.isArray(row.revision_history)?row.revision_history:(Array.isArray(items.get(row.id)?.revision_history)?items.get(row.id).revision_history:[])});
 for(const op of pending){
  if(op.entity!=="engineering-library")continue;
  const previous=items.get(op.id);
  if(op.action==="delete"&&previous)items.set(op.id,{...previous,is_active:false});
  if(op.action==="upsert"&&op.data?.id===op.id)items.set(op.id,{...previous,...op.data,_id:op.id});
 }
 return [...items.values()];
}
export async function persistLibraryChange({storage,recordKey,ownerId,item,archive=false,demo=false}){
 if(!ownerId||typeof item?.id!=="string"||!item.id)throw new Error("Item ou sessão da biblioteca inválido.");
 const keys=demo?[recordKey]:[recordKey,OFFLINE_QUEUE_KEY];
 let operation;
 await storage.updateItems(keys,current=>{
  const rows=parseRecordList(current[recordKey]);
  const previous=rows.find(row=>row?.id===item.id);
  if(archive&&!previous)throw new Error("Item da biblioteca não encontrado.");
  const next={...previous,...(archive?{is_active:false,updated_at:new Date().toISOString()}:item),id:item.id,_id:item.id};
  // An archive is a complete inactive upsert: an item created offline and
  // archived before its first sync must not become active on another device.
  operation=makePendingOperation(ownerId,{entity:"engineering-library",name:LIBRARY_MODULE,action:"upsert",id:item.id,data:libraryRemoteRow(next,ownerId)});
  const updates={[recordKey]:JSON.stringify([...rows.filter(row=>row?.id!==item.id),next])};
  if(!demo)updates[OFFLINE_QUEUE_KEY]=JSON.stringify(replacePendingOperation(parseRecordList(current[OFFLINE_QUEUE_KEY]),operation));
  return updates;
 });
 return {synced:false,localOnly:demo,queued:!demo,operation};
}
