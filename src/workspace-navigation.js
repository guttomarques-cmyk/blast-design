// Keep project context explicit in the URL so refresh and browser navigation
// never silently switch a project view into a global record view.
export function moduleHash(module,projectId=null){
 const params=new URLSearchParams({modulo:module});
 if(projectId)params.set("projeto",projectId);
 return "#"+params.toString();
}
export function workspaceRoute(hash){
 if(hash==="#portal")return {type:"portal"};
 const params=new URLSearchParams(String(hash||"").replace(/^#/,""));
 const module=params.get("modulo"),projectId=params.get("projeto")||null;
 if(module)return {type:"module",module,projectId};
 if(projectId)return {type:"project",projectId};
 return {type:"dashboard"};
}
export function scopedRecords(records,projectId,projects,module){
 const available=Array.isArray(records)?records:[];
 if(!projectId)return available;
 const list=Array.isArray(projects)?projects:[];
 const project=list.find(p=>p?._id===projectId);
 if(!project)return [];
 const uniqueName=project.nome&&list.filter(p=>p?.nome===project.nome).length===1;
 return available.filter(record=>record&&(record._projectId===projectId||
   module==="Bancadas"&&!record._projectId&&uniqueName&&record.projeto===project.nome));
}
