import {db} from './supabase.js';
import {authz,recordError,effectivePermission} from './api-access.js';
import {allRows,requireSession,getPermissions} from './auth.js';
export const STAFFING_ROLES=Object.freeze(['dispatch','negotiation_1','negotiation_2','tactical_lead','pursuit_lead','incident_lead']);
const TABLE='lspd_dispatch_staffing';
const COLUMNS=['id','version',...STAFFING_ROLES,'updated_at','updated_by'].join(',');
async function roster(env){
 const row=(await db(env,TABLE,{query:{select:COLUMNS,id:'eq.MAIN',limit:'1'}}))?.[0];
 if(!row)throw recordError('Leitstellenbesetzung fehlt. Bitte Migration v89 prüfen.',503);
 return row;
}
function permitted(au,row){return au.master===true||String(row.dispatch||'')===String(au.user.id);}
// Names are resolved from accounts, never accepted from the client. A disabled/deleted
// assignee remains identifiable as unavailable until a Master or Dispatch replaces it.
async function snapshot(env,au,row){
 const ids=[...new Set(STAFFING_ROLES.map(k=>row[k]).filter(Boolean))];
 const filter=`in.(${ids.map(x=>JSON.stringify(String(x))).join(',')})`;
 const [people,personnel]=ids.length?await Promise.all([db(env,'users',{query:{select:'id,name,active,approved',id:filter}}),db(env,'personnel',{query:{select:'user_id,call_sign',user_id:filter}})]):[[],[]];
 const calls=new Map((personnel||[]).map(p=>[String(p.user_id),String(p.call_sign||'')]));
 const byId=new Map((people||[]).map(u=>[String(u.id),u]));
 const slots=Object.fromEntries(STAFFING_ROLES.map(k=>{
  const uid=row[k];if(!uid)return [k,null];const u=byId.get(String(uid));
  return [k,{id:String(uid),name:u?.name||'Nicht verfügbares Konto',callSign:calls.get(String(uid))||'',available:u?.active===true&&u?.approved===true}];
 }));
 return {viewerId:String(au.user.id),version:row.version,slots,updatedAt:row.updated_at,master:au.master===true,canManage:permitted(au,row),canClaim:!row.dispatch,ownDispatch:String(row.dispatch||'')===String(au.user.id)};
}
async function freshActor(env,token){
 const a=await requireSession(env,token,{fresh:true});
 if(!a)throw Object.assign(recordError('Deine Sitzung ist abgelaufen. Bitte erneut anmelden.',401),{code:'SESSION_INVALID'});
 const p=await getPermissions(env,a.user,{fresh:true});
 const au={...a,...p,master:a.user.master===true};
 if(!effectivePermission(au,'patrols.view'))throw recordError('Keine Berechtigung für die Leitstelle.',403);
 return au;
}
export async function dispatchStaffing(method,args,env,token){
 if(!['getDispatchStaffing','getDispatchStaffingOptions','setDispatchStaffing'].includes(method))return undefined;
 // A mutation must not trust a cached Master flag or a stale session.
 const au=method==='getDispatchStaffing'?await authz(env,token,'patrols.view'):await freshActor(env,token);
 const row=await roster(env);
 if(method==='getDispatchStaffing')return snapshot(env,au,row);
 if(method==='getDispatchStaffingOptions'){
  if(!permitted(au,row))throw recordError('Nur der aktuelle Dispatch oder ein Master darf Positionen zuweisen.',403);
  return (await allRows(env,'users',{select:'id,name',active:'eq.true',approved:'eq.true',order:'name.asc,id.asc'})).map(u=>({id:String(u.id),name:String(u.name||'Unbekannt')}));
 }
 const d=args[1]||{},role=d.role,target=d.userId;
 if(!STAFFING_ROLES.includes(role)||!(target===null||typeof target==='string'&&target.length>0&&target.length<=128))throw recordError('Ungültige Position oder Person.',400);
 const own=String(au.user.id);
 if(!au.master){
  if(role==='dispatch'){
   if(!(row.dispatch===null&&target===own || row.dispatch===own&&target===null))throw recordError('Nur ein freier Dispatch kann selbst übernommen werden. Eine Fremdzuweisung ist Master vorbehalten.',403);
  }else if(!permitted(au,row))throw recordError('Nur der aktuelle Dispatch oder ein Master darf Positionen zuweisen.',403);
 }
 if(!Number.isSafeInteger(d.version)||d.version!==row.version)throw recordError('Die Besetzung wurde zwischenzeitlich geändert. Bitte erneut auswählen.',409);
 if(target!==null){
  const user=(await db(env,'users',{query:{select:'id,rank,active,approved,master',id:`eq.${target}`,limit:'1'}}))?.[0];
  if(!user||String(user.id)!==target||user.active!==true||user.approved!==true)throw recordError('Diese Person ist nicht aktiv oder nicht freigegeben.',400);
  if(role==='dispatch'&&target!==own){const p=await getPermissions(env,user,{fresh:true});if(!effectivePermission({...p,master:user.master===true},'patrols.view'))throw recordError('Diese Person hat keinen Zugriff auf die Leitstelle.',400);}
 }
 if(row[role]===target)return snapshot(env,au,row);
 const saved=await db(env,TABLE,{method:'PATCH',query:{id:'eq.MAIN',version:`eq.${row.version}`,select:COLUMNS},body:{[role]:target,version:row.version+1,updated_at:new Date().toISOString(),updated_by:own},prefer:'return=representation'});
 if(!saved?.length)throw recordError('Die Besetzung wurde zwischenzeitlich geändert. Bitte erneut auswählen.',409);
 return snapshot(env,au,saved[0]);
}
