import {db,rpc} from './supabase.js';
import {organizations,selectableOrganizations,leadershipScopes,memberOf} from './organization-hierarchy.js';
export {organizations};
const methods=new Set(['getDutyHistory','getWorkspace','saveWorkspaceEntry','getApplications','createApplication','decideApplication','getApplicationTypes','saveApplicationType']);
const err=(message,status=400)=>Object.assign(new Error(message),{status});
const s=v=>String(v??'').trim();
const effective=(a,p)=>a.master||((a.permissions.includes('*')||a.permissions.includes(p))&&(!a.departmentScopedPermissions.includes(p)||a.departmentPermissions.includes(p)));
const validOrg=v=>organizations.includes(v);
const uuid=v=>{if(!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(s(v)))throw err('Ungültige ID.');return s(v);};
const bounded=(v,max,required=true)=>{v=s(v);if((required&&!v)||v.length>max)throw err('Bitte gültige Eingaben machen (max. '+max+' Zeichen).');return v;};
const pag=v=>Math.max(0,Math.min(100000,Math.floor(Number(v)||0)));
const safeId=v=>{v=s(v);if(!/^[a-zA-Z0-9_-]{1,100}$/.test(v))throw err('Ungültige Kennung.');return v;};
const page=(rows,extra={})=>({...extra,items:rows.slice(0,50),hasMore:rows.length>50});
const queryPage=(offset,order='created_at.desc,id.asc')=>({offset:String(pag(offset)),limit:'51',order});
async function scopes(env,a){
 if(a.master)return organizations.slice();
 const [rows,ranks]=await Promise.all([db(env,'personnel',{query:{select:'department,unit,primary_division',user_id:`eq.${a.user.id}`,limit:'1'}}),db(env,'ranks',{query:{select:'id,name'}})]);
 const rank=ranks.find(r=>String(r.id)===String(a.user.rank)||r.name===a.user.rank)?.name||a.user.rank;
 return leadershipScopes(rows?.[0]||{},rank);
}
async function members(env,org){
 const people=(await db(env,'personnel',{query:{select:'user_id,department,unit,primary_division,call_sign',limit:'500'}})).filter(p=>memberOf(p,org));
 const ids=people.map(p=>safeId(p.user_id));if(!ids.length)return [];
 const [users,ranks]=await Promise.all([db(env,'users',{query:{select:'id,name,rank',id:`in.(${ids.join(',')})`,active:'eq.true',approved:'eq.true',order:'name.asc'}}),db(env,'ranks',{query:{select:'id,name'}})]);
 const rankMap=new Map(ranks.map(r=>[String(r.id),r.name])),pmap=new Map(people.map(p=>[String(p.user_id),p]));return users.map(u=>({id:u.id,name:u.name,rank:rankMap.get(String(u.rank))||u.rank,callSign:pmap.get(String(u.id))?.call_sign||''}));
}
async function teamPresence(env,a,roster){
 const ids=roster.map(m=>safeId(m.id)), filter=`in.(${ids.join(',')})`;
 const today=new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Vienna',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
 if(!ids.length)return {onDuty:effective(a,'patrols.view')?[]:null,vacations:[]};
 const [duty,leave]=await Promise.all([
   effective(a,'patrols.view')?db(env,'patrol_members',{query:{select:'user_id',user_id:filter}}).catch(()=>null):null,
   db(env,'fib_vacations',{query:{select:'created_by,metadata',created_by:filter,status:'eq.approved','metadata->>end_date':`gte.${today}`,order:'event_date.asc',limit:'500'}}).catch(()=>null)
 ]);
 // The calendar already exposes approved periods to all signed-in users; never return reasons or raw metadata.
 const rosterIds=new Set(ids);
 return {onDuty:duty===null?null:[...new Set(duty.map(r=>String(r.user_id)).filter(id=>rosterIds.has(id)))],vacations:leave===null?null:leave.filter(r=>rosterIds.has(String(r.created_by))&&/^\d{4}-\d{2}-\d{2}$/.test(r.metadata?.start_date||'')&&/^\d{4}-\d{2}-\d{2}$/.test(r.metadata?.end_date||'')&&r.metadata.end_date>=today).map(r=>({userId:r.created_by,start:r.metadata.start_date,end:r.metadata.end_date})),today};
}
const W='lspd_department_entries',A='lspd_applications',T='lspd_application_types';
export async function workflowDispatch(method,args,env,token,authz){
 if(!methods.has(method))return undefined;
 const d=args[1]||{},uidFor=a=>String(a.user.id);
 if(method==='getDutyHistory'){
  const a=await authz(env,token),uid=s(d.userId)||uidFor(a);safeId(uid);
  if(uid===uidFor(a)){if(!effective(a,'duty.view')&&!effective(a,'duty.manage'))throw err('Keine Dienstzeitenberechtigung.',403);}else if(!effective(a,'duty.manage'))throw err('Keine Berechtigung für fremde Dienstzeiten.',403);
  const [rows,totals]=await Promise.all([db(env,'lspd_duty_sessions',{query:{select:'id,started_at,ended_at,estimated_start',user_id:`eq.${uid}`,...queryPage(d.offset,'started_at.desc,id.asc')}}),rpc(env,'lspd_duty_totals_v64',{p_user:uid})]);return page(rows,{totals});
 }
 if(['getWorkspace','saveWorkspaceEntry'].includes(method)){
  const a=await authz(env,token,'workspace.view'),allowed=await scopes(env,a),org=s(d.organization)||(a.master?"High Command":allowed[0]),manage=effective(a,'workspace.manage');
  if(!org&&method==='getWorkspace')return {organizations:allowed,items:[],members:[],canManage:false,hasMore:false,assignmentRequired:true};
  if(!allowed.includes(org))throw err('Diese Organisation ist nicht freigegeben.',403);
  if(method==='getWorkspace'){
   const q={select:'id,kind,title,body,status,due_date,assignee_id,created_by_name,updated_at,version',organization:`eq.${org}`,...queryPage(d.offset,'updated_at.desc,id.asc')};if(!manage)q.status='neq.archived';
   if(['announcement','task','document'].includes(d.kind))q.kind='eq.'+d.kind;
   if(d.preview===true){q.limit='5';q.offset='0';}
   if(['open','done','archived'].includes(d.status)&& (manage||d.status!=='archived'))q.status='eq.'+d.status;
   const [rows,roster]=await Promise.all([db(env,W,{query:q}),d.includeMembers===false?null:members(env,org)]);
   const presence=d.includePresence===true&&roster?await teamPresence(env,a,roster):undefined;
   return page(rows,{organizations:allowed,organization:org,members:roster,canManage:manage,canReview:effective(a,'applications.view')&&effective(a,'applications.manage'),presence});
  }
  if(!manage)throw err('Keine Verwaltungsberechtigung.',403);
  const kind=s(d.kind),status=s(d.status)||'open';if(!['announcement','task','document'].includes(kind)||!['open','done','archived'].includes(status))throw err('Ungültiger Typ oder Status.');
  let assignee=null,due=null;if(kind==='task'){if(d.assigneeId){assignee=safeId(d.assigneeId);if(!(await members(env,org)).some(m=>m.id===assignee))throw err('Zuständige Person gehört nicht zur Organisation.');}if(d.dueDate){due=s(d.dueDate);if(!/^\d{4}-\d{2}-\d{2}$/.test(due)||!Number.isFinite(Date.parse(due))||new Date(due).toISOString().slice(0,10)!==due)throw err('Ungültige Frist.');}}
  const body={kind,status,title:bounded(d.title,180),body:bounded(d.body,30000,false),assignee_id:assignee,due_date:due,updated_at:new Date().toISOString()};
  if(!d.id){const rows=await db(env,W,{method:'POST',body:{...body,organization:org,created_by:uidFor(a),created_by_name:a.user.name||''},prefer:'return=representation'});return rows[0];}
  const version=Number(d.version);if(!Number.isSafeInteger(version)||version<1)throw err('Versionsnummer fehlt.');const rows=await db(env,W,{method:'PATCH',query:{id:`eq.${uuid(d.id)}`,organization:`eq.${org}`,version:`eq.${version}`},body:{...body,version:version+1},prefer:'return=representation'});if(!rows.length)throw err('Eintrag wurde geändert oder ist nicht verfügbar.',409);return rows[0];
 }
 const a=await authz(env,token,'applications.view'),uid=uidFor(a),manage=effective(a,'applications.manage');
 if(method==='getApplicationTypes'){const rows=await db(env,T,{query:{select:'id,title,target_organization,choose_organization,active,instructions',...(a.master?{}:{active:'eq.true'}),order:'title.asc',limit:'100'}});return {items:rows,organizations:selectableOrganizations,canConfigure:a.master};}
 if(method==='saveApplicationType'){
  if(!a.master)throw err('Nur Master dürfen Antragsarten konfigurieren.',403);const choose=d.chooseOrganization===true,target=choose?null:s(d.targetOrganization);if(!choose&&!selectableOrganizations.includes(target))throw err('Ungültige Zielorganisation.');const body={id:d.id?safeId(d.id):'type_'+crypto.randomUUID().replace(/-/g,''),title:bounded(d.title,100),target_organization:target,choose_organization:choose,active:d.active!==false,instructions:bounded(d.instructions,2000,false)};return (await db(env,T,{method:'POST',body,prefer:'resolution=merge-duplicates,return=representation'}))[0];
 }
 if(method==='getApplications'){
  const review=d.mode==='review';if(review&&!manage)throw err('Keine Bearbeitungsberechtigung.',403);const allowed=review?await scopes(env,a):[];const q={select:'id,type_id,type_title,applicant_id,applicant_name,target_organization,title,body,status,decision_note,decided_by_name,created_at,updated_at',...queryPage(d.offset)};
  if(!review)q.applicant_id=`eq.${uid}`;else if(s(d.organization)){const org=s(d.organization);if(!allowed.includes(org))throw err('Diese Organisation ist nicht freigegeben.',403);q.target_organization=`eq.${org}`;}else if(!a.master){if(!allowed.length)return page([],{canManage:manage});q.target_organization=`in.(${allowed.map(v=>'"'+v+'"').join(',')})`;}
  if(['pending','approved','rejected','cancelled'].includes(d.status))q.status='eq.'+d.status;return page((await db(env,A,{query:q})).map(r=>({...r,canDecide:review&&manage&&String(r.applicant_id)!==uid&&r.status==="pending"})),{canManage:manage});
 }
 if(method==='createApplication'){
  const types=await db(env,T,{query:{select:'id,title,target_organization,choose_organization,active',id:`eq.${safeId(d.typeId)}`,active:'eq.true',limit:'1'}}),type=types[0];if(!type)throw err('Antragsart nicht verfügbar.');const target=type.choose_organization?s(d.targetOrganization):type.target_organization;if(!selectableOrganizations.includes(target))throw err('Bitte eine eindeutige Zielorganisation wählen. Bei älteren Antragsarten muss Master das Ziel aktualisieren.');
  const rows=await db(env,A,{method:'POST',body:{type_id:type.id,type_title:type.title,applicant_id:uid,applicant_name:a.user.name||'',target_organization:target,title:bounded(d.title,180),body:bounded(d.body,12000)},prefer:'return=representation'});return rows[0];
 }
 const status=s(d.status),id=uuid(d.id);if(!['approved','rejected','cancelled'].includes(status))throw err('Ungültige Entscheidung.');const current=(await db(env,A,{query:{select:'id,applicant_id,target_organization,status',id:`eq.${id}`,limit:'1'}}))[0];
 if(!current)throw err('Antrag nicht verfügbar.',404);
 if(status==='cancelled'){if(current.applicant_id!==uid)throw err('Keine Berechtigung.',403);}else if(!manage||current.applicant_id===uid||!(await scopes(env,a)).includes(current.target_organization))throw err('Keine Berechtigung für diese Entscheidung.',403);
 const note=bounded(d.note,2000,status==='rejected');const rows=await db(env,A,{method:'PATCH',query:{id:`eq.${id}`,status:'eq.pending'},body:{status,decision_note:note,decided_by:uid,decided_by_name:a.user.name||'',updated_at:new Date().toISOString()},prefer:'return=representation'});if(!rows.length)throw err('Antrag wurde bereits bearbeitet.',409);return rows[0];
}
