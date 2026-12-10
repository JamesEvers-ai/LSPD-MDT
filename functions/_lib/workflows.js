import {db,rpc,dbCount} from './supabase.js';
import {organizations,selectableOrganizations,leadershipScopes,memberOf,directScopes,descendants} from './organization-hierarchy.js';
import {rankRows,allRows} from './auth.js';
import {academyCanManage} from './academy.js';
export {organizations};
const methods=new Set(['getDutyHistory','getWorkspace','saveWorkspaceEntry','getApplications','createApplication','decideApplication','getApplicationTypes','saveApplicationType','getWorkspaceLeadership','getWorkspaceDevelopment','saveWorkspaceDevelopment']);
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
// Leadership data is scoped before any sensitive query. Never use a client-supplied member list.
const DEV='lspd_department_development';
const canLead=a=>effective(a,'workspace.manage')&&effective(a,'officers.view');
const canDevelop=a=>canLead(a)&&effective(a,'workspace.development');
const rankKey=v=>s(v).toLowerCase().replace(/[^a-z0-9]/g,'');
function positions(org,roster){
 const scopes=[org,...descendants(org)];
 const shared=['Patrol Division','Patrol Unit','Investigative Division','Detective Bureau'];
 return scopes.filter(x=>!shared.includes(x)).map(scope=>{
  const leaf=scope.split(' – ').at(-1);
  const expected=({'Central Division':'Commander of C.D.','Northern Division':'Commander of N.D.','Internal Affairs Division':'Commander of I.A.D.','High Command':'Chief of Police'})[scope]||(['Patrol Division','Investigative Division','Metropolitan Division','Support Division'].includes(leaf)?'Captain II':'Lieutenant II');
  const holders=roster.filter(m=>m.scopes.includes(scope)&&rankKey(m.rank)===rankKey(expected)).map(m=>({name:m.name,id:m.id}));
  return {organization:scope,rank:expected,holders};
 });
}
async function leadershipRoster(env,org){
 const people=(await allRows(env,'personnel',{select:'user_id,department,unit,primary_division,call_sign',order:'user_id.asc'})).filter(p=>memberOf(p,org));
 const map=new Map(people.map(p=>[safeId(p.user_id),p]));const ids=[...map.keys()];if(!ids.length)return [];
 const rs=await rankRows(env),rmap=new Map(rs.flatMap(r=>[[String(r.id),r.name],[r.name,r.name]]));let users=[];
 for(let i=0;i<ids.length;i+=100)users.push(...await allRows(env,'users',{select:'id,name,rank',id:`in.(${ids.slice(i,i+100).join(',')})`,active:'eq.true',approved:'eq.true',order:'id.asc'}));
 return users.filter(u=>map.has(String(u.id))).map(u=>({id:u.id,name:u.name,rank:rmap.get(String(u.rank))||u.rank,callSign:map.get(String(u.id)).call_sign||'',scopes:directScopes(map.get(String(u.id)))})).sort((a,b)=>a.name.localeCompare(b.name));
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
 if(['getWorkspaceLeadership','getWorkspaceDevelopment','saveWorkspaceDevelopment'].includes(method)){
  const a=await authz(env,token,'workspace.view'),org=s(d.organization);
  if(!canLead(a)||!org)throw err('Keine Führungsberechtigung für diese Organisation.',403);
  const allowed=await scopes(env,a);
  if(!allowed.includes(org))throw err('Keine Führungsberechtigung für diese Organisation.',403);
  if(method!=='getWorkspaceLeadership'&&!canDevelop(a))throw err('Keine Berechtigung für Personalentwicklung.',403);
  const roster=await leadershipRoster(env,org),ids=roster.map(m=>safeId(m.id));
  if(method==='getWorkspaceLeadership'){
   const metrics={},errors=[];const measure=async(k,fn)=>{try{metrics[k]=await fn();}catch{metrics[k]=null;errors.push(k);}};
   if(effective(a,'duty.manage'))await measure('hours',()=>ids.length?rpc(env,'lspd_workspace_duty_v84',{p_users:ids}):{});
   if(effective(a,'applications.view')&&effective(a,'applications.manage'))await measure('applications',()=>dbCount(env,A,{status:'eq.pending',target_organization:`in.(${[org,...descendants(org)].filter(x=>allowed.includes(x)).map(x=>'"'+x+'"').join(',')})`}));
   if(effective(a,'academy.view')&&(a.master||effective(a,'academy.manage'))){const rs=await rankRows(env);const rank=rs.find(r=>String(r.id)===String(a.user.rank)||r.name===a.user.rank);if(academyCanManage(a,rank))await measure('academy',async()=>{let rows=[];for(let i=0;i<ids.length;i+=100)rows.push(...await allRows(env,'lspd_academy_passes',{select:'id,user_id,steps',user_id:`in.(${ids.slice(i,i+100).join(',')})`,active:'eq.true',order:'id.asc'}));return rows.filter(r=>ids.includes(String(r.user_id))).map(r=>({userId:r.user_id,total:r.steps.length,completed:r.steps.filter(x=>x.completed_at).length}));});}
   return {organization:org,roster,positions:positions(org,roster),metrics,errors,canDevelop:canDevelop(a)};
  }
  if(method==='getWorkspaceDevelopment'){
   const eligible=roster.filter(m=>String(m.id)!==uidFor(a)), visibleIds=eligible.map(m=>safeId(m.id));
   if(!visibleIds.length&&!a.master)return page([],{members:eligible});
   const q={select:'id,user_id,user_name,title,body,status,review_date,updated_by_name,updated_at,version',organization:`eq.${org}`,...(a.master?{}:{user_id:`in.(${visibleIds.join(',')})`}),...queryPage(d.offset,'updated_at.desc,id.asc')};
   return page(await db(env,DEV,{query:q}),{members:eligible});
  }
  const target=safeId(d.userId);if(!ids.includes(target)||target===uidFor(a))throw err('Nur andere aktive Mitglieder dieser Organisation können beurteilt werden.',403);
  const status=s(d.status)||'open';if(!['open','done','archived'].includes(status))throw err('Ungültiger Status.');
  const date=s(d.reviewDate);if(date&&(!/^\d{4}-\d{2}-\d{2}$/.test(date)||!Number.isFinite(Date.parse(date))||new Date(date).toISOString().slice(0,10)!==date))throw err('Ungültiges Wiedervorlagedatum.');
  const body={title:bounded(d.title,180),body:bounded(d.body,12000),status,review_date:date||null,updated_by_name:a.user.name||'',updated_at:new Date().toISOString()};
  if(!d.id)return (await db(env,DEV,{method:'POST',body:{...body,organization:org,user_id:target,user_name:roster.find(m=>m.id===target).name,created_by:uidFor(a)},prefer:'return=representation'}))[0];
  const version=Number(d.version);if(!Number.isSafeInteger(version)||version<1)throw err('Versionsnummer fehlt.');
  const rows=await db(env,DEV,{method:'PATCH',query:{id:`eq.${uuid(d.id)}`,organization:`eq.${org}`,user_id:`eq.${target}`,version:`eq.${version}`},body:{...body,version:version+1},prefer:'return=representation'});
  if(!rows.length)throw err('Eintrag wurde geändert oder ist nicht verfügbar.',409);return rows[0];
 }
 if(['getWorkspace','saveWorkspaceEntry'].includes(method)){
  const a=await authz(env,token,'workspace.view'),allowed=await scopes(env,a),org=s(d.organization)||(a.master?"High Command":allowed[0]),manage=effective(a,'workspace.manage');
  if(!org&&method==='getWorkspace')return {organizations:allowed,items:[],members:[],canManage:false,hasMore:false,assignmentRequired:true};
  if(!allowed.includes(org))throw err('Diese Organisation ist nicht freigegeben.',403);
  if(method==='getWorkspace'){
   const q={select:'id,kind,title,body,status,due_date,assignee_id,created_by_name,updated_at,version',organization:`eq.${org}`,...queryPage(d.offset,'updated_at.desc,id.asc')};if(!manage)q.status='neq.archived';
   if(['announcement','task','document','regulation','appointment'].includes(d.kind))q.kind='eq.'+d.kind;
   if(d.preview===true){q.limit='5';q.offset='0';}
   if(['open','done','archived'].includes(d.status)&& (manage||d.status!=='archived'))q.status='eq.'+d.status;
   const [rows,roster]=await Promise.all([db(env,W,{query:q}),d.includeMembers===false?null:members(env,org)]);
   const presence=d.includePresence===true&&roster?await teamPresence(env,a,roster):undefined;
   return page(rows,{organizations:allowed,organization:org,members:roster,canManage:manage,canLead:canLead(a),canDevelop:canDevelop(a),canReview:effective(a,'applications.view')&&effective(a,'applications.manage'),presence});
  }
  if(!manage)throw err('Keine Verwaltungsberechtigung.',403);
  const kind=s(d.kind),status=s(d.status)||'open';if(!['announcement','task','document','regulation','appointment'].includes(kind)||!['open','done','archived'].includes(status))throw err('Ungültiger Typ oder Status.');
  let assignee=null,due=null;if(kind==='task'||kind==='appointment'){if(kind==='task'&&d.assigneeId){assignee=safeId(d.assigneeId);if(!(await members(env,org)).some(m=>m.id===assignee))throw err('Zuständige Person gehört nicht zur Organisation.');}if(d.dueDate){due=s(d.dueDate);if(!/^\d{4}-\d{2}-\d{2}$/.test(due)||!Number.isFinite(Date.parse(due))||new Date(due).toISOString().slice(0,10)!==due)throw err('Ungültige Frist.');}}
  if(kind==='appointment'&&!due)throw err('Bitte ein Termindatum hinterlegen.');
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
