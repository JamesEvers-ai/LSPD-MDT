import {db} from './supabase.js';
import {rankRows} from './auth.js';
import {authz,text,id,recordError,effectivePermission} from './api-access.js';
import {academyCanManage,academyReleased} from './academy.js';
const TABLE='lspd_academy_passes';
const METHODS=new Set(['academyPassList','academyPassDetail','academyPassOptions','academyPassSave','academyPassConfirm']);
const validId=v=>{const s=text(v);if(!/^[A-Za-z0-9_-]{1,80}$/.test(s))throw recordError('Ungültige Kennung.');return s;};
const bounded=(v,max)=>{const s=text(v);if(!s||s.length>max)throw recordError(`Bitte einen Text mit 1–${max} Zeichen eingeben.`);return s;};
const cols='id,user_id,user_name,fto_id,fto_name,title,steps,version,created_by,updated_at,active';
const summary=r=>{const {steps,...rest}=r;return {...rest,total:steps.length,completed:steps.filter(s=>s.completed_at).length};};
export async function academyPassDispatch(method,args,env,token){
 if(!METHODS.has(method))return undefined;
 const au=await authz(env,token,'academy.view');if(!au.master&&!au.department)throw recordError('Keine Academy-Zuordnung.',403);
 const ranks=await rankRows(env),rank=ranks.find(r=>String(r.id)===String(au.user.rank)||r.name===au.user.rank),manage=academyCanManage(au,rank),uid=validId(au.user.id);
 const ftoEligible=manage||/^Officer III\+1$/i.test(rank?.name||'');
 const d=args[1]||{};
 const get=async v=>{const rows=await db(env,TABLE,{query:{select:cols,id:'eq.'+validId(v),limit:'1'}});if(!rows?.length)throw recordError('Ausbildungspass nicht gefunden.',404);return rows[0];};
 const mayRead=r=>manage||r.active&&(r.user_id===uid||(ftoEligible&&r.fto_id===uid));
 if(method==='academyPassList'){
  const admin=d.mode==='manage';if(admin&&!manage)throw recordError('Keine Ausbilderberechtigung.',403);
  const offset=Math.max(0,Math.min(10000,Math.floor(Number(d.offset)||0)));
  const query={...(d.userId?{user_id:'eq.'+validId(d.userId)}:{}),select:cols,order:'updated_at.desc,id.asc',offset:String(offset),limit:'51',...(admin?{}:{active:'eq.true',...(ftoEligible?{or:`(user_id.eq.${uid},fto_id.eq.${uid})`}:{user_id:`eq.${uid}`})})};
  const rows=(await db(env,TABLE,{query})||[]).filter(mayRead);return {manage,fto:ftoEligible,items:rows.slice(0,50).map(summary),hasMore:rows.length>50};
 }
 if(method==='academyPassDetail'){const r=await get(d.id);if(!mayRead(r))throw recordError('Keine Freigabe für diesen Ausbildungspass.',403);return {...r,canEdit:manage,canConfirm:r.active&&(manage||ftoEligible&&r.fto_id===uid)&&r.user_id!==uid};}
 if(method==='academyPassOptions'){
  if(!manage)throw recordError('Keine Ausbilderberechtigung.',403);
  const [users,tests]=await Promise.all([db(env,'users',{query:{select:'id,name,rank,active,approved',active:'eq.true',approved:'eq.true',order:'name.asc',limit:'500'}}),db(env,'academy_tests',{query:{select:'id,title,active,eligible_rank_ids,eligible_user_ids',active:'eq.true',order:'title.asc',limit:'200'}})]);
  return {users:(users||[]).map(u=>({id:u.id,name:u.name,rank:u.rank,fto:/^Officer III\+1$/i.test(ranks.find(r=>r.id===u.rank||r.name===u.rank)?.name||'')})),tests:(tests||[]).map(({id,title})=>({id,title}))};
 }
 if(method==='academyPassSave'){
  if(!manage)throw recordError('Keine Ausbilderberechtigung.',403);
  const previous=d.id?await get(d.id):null,userId=validId(d.userId),ftoId=d.ftoId?validId(d.ftoId):null;
  if(previous&&previous.user_id!==userId)throw recordError('Teilnehmer eines bestehenden Passes kann nicht gewechselt werden.');
  if(ftoId===userId)throw recordError('Teilnehmer und FTO müssen verschieden sein.');
  if(previous&&Number(d.version)!==previous.version)throw recordError('Ausbildungspass wurde geändert. Bitte neu öffnen.',409);
  const users=await db(env,'users',{query:{select:'id,name,rank,active,approved',id:`in.(${[userId,ftoId].filter(Boolean).join(',')})`}});
  const trainee=users?.find(u=>u.id===userId&&u.active&&u.approved),fto=users?.find(u=>u.id===ftoId&&u.active&&u.approved);
  if(!trainee||(ftoId&&(!fto||!/^Officer III\+1$/i.test(ranks.find(r=>r.id===fto.rank||r.name===fto.rank)?.name||''))))throw recordError('Teilnehmer oder FTO nicht gültig (FTO: Officer III+1).');
  if(!Array.isArray(d.steps)||d.steps.length<1||d.steps.length>40)throw recordError('Bitte 1 bis 40 Ausbildungsschritte hinterlegen.');
  const old=new Map((previous?.steps||[]).map(s=>[s.id,s])),seen=new Set(),now=new Date().toISOString();
  const steps=d.steps.map(s=>{if(!s||typeof s!=='object')throw recordError('Ungültiger Ausbildungsschritt.');const title=bounded(s.title,180),kind=text(s.kind);if(!['practical','qualification','test'].includes(kind))throw recordError('Ungültiger Ausbildungsschritt.');const test_id=kind==='test'?validId(s.test_id):null;const prior=s.id?old.get(s.id):null; if(s.id&&!prior)throw recordError('Unbekannter Ausbildungsschritt.');const same=prior&&prior.title===title&&prior.kind===kind&&prior.test_id===test_id;const sid=same?prior.id:id('APS');if(seen.has(sid))throw recordError('Doppelter Ausbildungsschritt.');seen.add(sid);return same?prior:{id:sid,title,kind,test_id,assigned_at:now};});
  const tests=[...new Set(steps.filter(s=>s.kind==='test'&&!s.completed_at).map(s=>s.test_id))];
  if(tests.length){const rows=await db(env,'academy_tests',{query:{select:'id,active,eligible_rank_ids,eligible_user_ids',id:`in.(${tests.join(',')})`}});const trank=ranks.find(r=>r.id===trainee.rank||r.name===trainee.rank);if(tests.some(t=>!academyReleased(rows?.find(r=>r.id===t),{user:trainee},trank)))throw recordError('Mindestens eine Prüfung ist für den Teilnehmer nicht freigegeben. Bitte zuerst in der Academy freigeben.');}
  const patch={user_id:userId,user_name:trainee.name,fto_id:ftoId,fto_name:fto?.name||'',title:bounded(d.title,180),steps,active:d.active!==false};
  const rows=await db(env,TABLE,previous?{method:'PATCH',query:{id:'eq.'+previous.id,version:'eq.'+previous.version,select:cols},body:patch,prefer:'return=representation'}:{method:'POST',query:{select:cols},body:{...patch,id:id('AP'),created_by:uid},prefer:'return=representation'});
  if(!rows?.length)throw recordError('Ausbildungspass wurde geändert. Bitte neu öffnen.',409);return rows[0];
 }
 if(method==='academyPassConfirm'){
  const r=await get(d.id);if(!r.active||r.user_id===uid||!(manage||ftoEligible&&r.fto_id===uid))throw recordError('Keine Bestätigungsberechtigung.',403);
  if(Number(d.version)!==r.version)throw recordError('Ausbildungspass wurde geändert. Bitte neu öffnen.',409);
  const step=r.steps.find(s=>s.id===d.stepId);if(!step||step.completed_at||step.kind==='test'||(!manage&&step.kind!=='practical'))throw recordError('Dieser Schritt darf nicht manuell bestätigt werden.',403);
  const note=text(d.note);if(note.length>500)throw recordError('Vermerk maximal 500 Zeichen.');
  const steps=r.steps.map(s=>s.id===step.id?{...s,completed_at:new Date().toISOString(),completed_by:uid,completed_by_name:au.user.name,note}:s);
  const rows=await db(env,TABLE,{method:'PATCH',query:{id:'eq.'+r.id,version:'eq.'+r.version,select:cols},body:{steps},prefer:'return=representation'});if(!rows?.length)throw recordError('Ausbildungspass wurde geändert. Bitte neu öffnen.',409);return rows[0];
 }
}
