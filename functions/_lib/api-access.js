import {requireSession,getPermissions} from "./auth.js";
export const text=v=>String(v??"").trim();
export const id=prefix=>prefix+crypto.randomUUID().replace(/-/g,"").slice(0,14).toUpperCase();
export async function authz(env,token,permission,{fresh=false}={}){
  const auth=await requireSession(env,token,{fresh});
  if(!auth)throw Object.assign(new Error("Deine Sitzung ist abgelaufen. Bitte erneut anmelden."),{status:401,code:"SESSION_INVALID"});
  const p=await getPermissions(env,auth.user,{fresh});
  const hasRankPermission=auth.user.master===true||p.permissions.includes("*")||!permission||p.permissions.includes(permission);
  if(!hasRankPermission)throw Object.assign(new Error("Du besitzt nicht die erforderliche Berechtigung."),{status:403});
  const departmentScoped=permission && Array.isArray(p.departmentScopedPermissions) && p.departmentScopedPermissions.includes(permission);
  if(auth.user.master!==true&&departmentScoped&&!p.departmentPermissions.includes(permission))throw Object.assign(new Error(`Deine Abteilung „${p.department||"nicht zugeordnet"}“ ist für diese Berechtigung nicht freigeschaltet.`),{status:403});
  return {...auth,master:auth.user.master===true,permissions:p.permissions,department:p.department||"",departmentPermissions:p.departmentPermissions||[],departmentScopedPermissions:p.departmentScopedPermissions||[]};
}
export async function permissionsFor(env,auth){return {master:auth.master,permissions:auth.permissions,department:auth.department||"",departmentPermissions:auth.departmentPermissions||[],departmentScopedPermissions:auth.departmentScopedPermissions||[]}}
export const recordError=(message,status=400)=>Object.assign(new Error(message),{status});
export function effectivePermission(au,permission){return !!permission&&(au.master||((au.permissions.includes("*")||au.permissions.includes(permission))&&(!au.departmentScopedPermissions.includes(permission)||au.departmentPermissions.includes(permission))));}
