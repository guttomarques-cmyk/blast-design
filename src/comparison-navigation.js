import {projectArchived} from "./project-profile.js";

// Explicit project context always wins. Auto-open only when there is a single
// active project; never guess among multiple projects or replace an invalid ID.
export function comparisonEntryProject(projects, projectId=null){
 const rows=(Array.isArray(projects)?projects:[]).filter(p=>typeof p?._id==="string"&&p._id);
 if(projectId)return rows.find(p=>p._id===projectId)||null;
 const active=rows.filter(p=>!projectArchived(p));
 return active.length===1?active[0]:null;
}
