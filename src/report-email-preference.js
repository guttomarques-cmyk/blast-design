// A report recipient is an account preference, not a delivery service.
// Never use an embedded address, and honor an explicitly cleared preference.
export function latestReportEmail(records){
 if(!Array.isArray(records))return "";
 for(let i=records.length-1;i>=0;i--){
  const record=records[i];
  if(record&&Object.hasOwn(record,"emailRelatorios"))return typeof record.emailRelatorios==="string"?record.emailRelatorios.trim():"";
 }
 return "";
}
