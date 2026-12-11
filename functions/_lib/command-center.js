import {db,dbCount,rpc} from './supabase.js';
import {allRows,rankRows} from './auth.js';
import {authz,effectivePermission} from './api-access.js';
import {primaryFor,leadershipScopes} from './organization-hierarchy.js';
import {academyCanManage} from './academy.js';

// The fallback is intentionally bounded; a large dataset requires the SQL aggregate.
const FALLBACK_PAGE=200,FALLBACK_MAX=1000;
const schemaError=e=>['PGRST202','PGRST204','PGRST205','42883','42703','42P01'].includes(e?.code)||[400,404].includes(e?.status);
const metricError=(code)=>Object.assign(new Error(code),{code});
async function boundedRows(env,table,query){
 const rows=[];
 for(let offset=0;offset<=FALLBACK_MAX;offset+=FALLBACK_PAGE){
  const page=await db(env,table,{query:{...query,offset:String(offset),limit:String(FALLBACK_PAGE)}});
  if(!Array.isArray(page))throw metricError('INVALID_RESPONSE');
  rows.push(...page);if(rows.length>FALLBACK_MAX)throw metricError('AGGREGATE_REQUIRED');
  if(page.length<FALLBACK_PAGE)return rows;
 }
 throw metricError('AGGREGATE_REQUIRED');
}
function nonnegative(value){if(value==null||value===''||!Number.isFinite(Number(value))||Number(value)<0)throw metricError('INVALID_RESPONSE');return Number(value);}
// Vienna's Monday at midnight, including DST. Resolve local wall time to UTC.
export function viennaWeekStart(now){
 const fmt=new Intl.DateTimeFormat('en-GB',{timeZone:'Europe/Vienna',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'});
 const wall=t=>{const p=Object.fromEntries(fmt.formatToParts(t).map(x=>[x.type,x.value]));return Date.UTC(+p.year,+p.month-1,+p.day,+p.hour,+p.minute,+p.second);};
 const date=new Date(wall(now));date.setUTCHours(0,0,0,0);date.setUTCDate(date.getUTCDate()-((date.getUTCDay()+6)%7));
 const target=date.getTime();let utc=target;for(let i=0;i<3;i++)utc+=target-wall(new Date(utc));return utc;
}
export function dutySeconds(rows,start,end){
 const grouped=new Map();for(const r of rows){const a=Math.max(start,Date.parse(r.started_at)),b=Math.min(end,r.ended_at==null?end:Date.parse(r.ended_at));if(!Number.isFinite(a)||!Number.isFinite(b)||r.user_id==null)throw metricError('INVALID_RESPONSE');if(b<=a)continue;const id=String(r.user_id);if(!grouped.has(id))grouped.set(id,[]);grouped.get(id).push([a,b]);}
 let ms=0;for(const spans of grouped.values()){let last=start;for(const [a,b] of spans.sort((x,y)=>x[0]-y[0]||x[1]-y[1])){ms+=Math.max(0,b-Math.max(a,last));last=Math.max(last,b);}}return ms/1000;
}
async function fallbackPresence(env){const [users,members]=await Promise.all([boundedRows(env,'users',{select:'id',active:'eq.true',approved:'eq.true',order:'id.asc'}),boundedRows(env,'patrol_members',{select:'user_id,patrol_id',order:'user_id.asc,patrol_id.asc'})]);const active=new Set(users.map(u=>String(u.id)));return new Set(members.map(m=>String(m.user_id)).filter(id=>active.has(id))).size;}
async function fallbackHours(env){const end=Date.now(),start=viennaWeekStart(new Date(end)),lo=new Date(start).toISOString(),hi=new Date(end).toISOString();const rows=await boundedRows(env,'lspd_duty_sessions',{select:'user_id,started_at,ended_at',started_at:'lt.'+hi,or:`(ended_at.is.null,ended_at.gt.${lo})`,order:'started_at.asc,id.asc'});return dutySeconds(rows,start,end);}
async function fallbackBonuses(env){const rows=await boundedRows(env,'fib_bonus_payouts',{select:'id,status,total_amount',status:'in.(pending,approved)',order:'id.asc'});let pending=0,approved=0,outstanding=0;for(const r of rows){if(r.status==='pending')pending++;else if(r.status==='approved')approved++;else continue;outstanding+=nonnegative(r.total_amount);}return {pending,approved,outstanding};}
async function count(env,table,filters){try{return await dbCount(env,table,filters);}catch(e){if(e.code!=='COUNT_HEADER_MISSING'&&![405,501].includes(e.status))throw e;return (await boundedRows(env,table,{...filters,select:'id',order:'id.asc'})).length;}}
// Only aggregate data. The entry permission never replaces the source-module permissions.
export async function commandDispatch(method,args,env,token){
 if(method!=='getCommandCenter')return undefined;
 const au=await authz(env,token,'command.view');
 const has=p=>effectivePermission(au,p), both=(a,b)=>has(a)&&has(b);
 const cards={},errors=[],issues={},fallbacks=[];
 const fail=(name,e)=>{errors.push(name);const code=String(e?.code||e?.status||'FETCH_FAILED');issues[name]=/^[A-Z0-9_]{3,40}$/.test(code)?code:'FETCH_FAILED';console.warn('Command Center metric unavailable',name,issues[name]);};
 const jobs=[];
 const add=(name,allowed,fn)=>{if(!allowed)return;cards[name]=null;jobs.push(async()=>{try{cards[name]=await fn();}catch(e){fail(name,e);}});};
 const active={active:'eq.true',approved:'eq.true'};
 // Rank and personnel reads are needed only for permissions that actually use them.
 let ranksPromise;
 const ranks=()=>ranksPromise??=rankRows(env);
 add('personnel',has('officers.view'),async()=>{
  const [users,people,rs]=await Promise.all([
   allRows(env,'users',{select:'id,rank',...active,order:'id.asc'}),
   allRows(env,'personnel',{select:'user_id,department,unit,primary_division',order:'user_id.asc'}),ranks()]);
  const byId=new Map(people.map(p=>[String(p.user_id),p]));
  const byRank=new Map(rs.flatMap(r=>[[String(r.id),r.name],[String(r.name),r.name]]));
  const distribution={'Central Division':0,'Northern Division':0,'Internal Affairs Division':0,'High Command':0,'Nicht eindeutig zugeordnet':0};
  let rookies=0;
  for(const u of users){const p=byId.get(String(u.id))||{};const branch=primaryFor(p)||((p.department==='High Command'||p.unit==='High Command')?'High Command':'Nicht eindeutig zugeordnet');distribution[branch]++;if(/^rookie$/i.test(byRank.get(String(u.rank))||String(u.rank||'')))rookies++;}
  return {active:users.length,rookies,distribution};
 });
 add('registrations',au.master,()=>count(env,'users',{approved:'eq.false',active:'eq.false'}));
 add('duty',has('patrols.view')||has('duty.manage'),async()=>{
  const presence=has('patrols.view'),hours=has('duty.manage');let original;
  try{original=await rpc(env,'lspd_command_duty_v83',{p_presence:presence,p_hours:hours});}catch(e){if(!schemaError(e)){if(presence)fail('presence',e);if(hours)fail('hours',e);return {onDuty:null,weekSeconds:null};}}
  const result={onDuty:null,weekSeconds:null};
  for(const [allowed,field,key,fn] of [[presence,'onDuty','presence',fallbackPresence],[hours,'weekSeconds','hours',fallbackHours]]){
   if(!allowed)continue;
   try{result[field]=nonnegative(original?.[field]);}catch{try{result[field]=await fn(env);fallbacks.push(key);}catch(e){fail(key,e);}}
  }return result;
 });
 add('vacations',both('vacations.view','vacations.manage'),()=>count(env,'fib_vacations',{status:'eq.pending'}));
 add('bonuses',both('bonuses.view','bonuses.manage'),async()=>{try{const r=await rpc(env,'lspd_command_bonuses_v83');return {pending:nonnegative(r?.pending),approved:nonnegative(r?.approved),outstanding:nonnegative(r?.outstanding)};}catch(e){if(!schemaError(e)&&e.code!=='INVALID_RESPONSE')throw e;const r=await fallbackBonuses(env);fallbacks.push('bonuses');return r;}});
 add('accounting',has('accounting.view'),async()=>{const r=(await db(env,'fib_org_account',{query:{select:'balance',id:'eq.MAIN',limit:'1'}}))?.[0];if(!r)throw metricError('ACCOUNT_NOT_CONFIGURED');if(r.balance==null||r.balance===''||!Number.isFinite(Number(r.balance)))throw metricError('INVALID_RESPONSE');return Number(r.balance);});
 add('applications',both('applications.view','applications.manage'),async()=>{
  let filter={status:'eq.pending'},scope='Gesamtes LSPD';
  if(!au.master){const [p,rs]=await Promise.all([db(env,'personnel',{query:{select:'department,unit,primary_division',user_id:'eq.'+au.user.id,limit:'1'}}),ranks()]);const rank=rs.find(r=>String(r.id)===String(au.user.rank)||r.name===au.user.rank)?.name||au.user.rank;const allowed=leadershipScopes(p?.[0]||{},rank);scope='Eigener Zuständigkeitsbereich';if(!allowed.length)return {pending:0,scope};filter.target_organization=`in.(${allowed.map(v=>'"'+v+'"').join(',')})`;}
  return {pending:await count(env,'lspd_applications',filter),scope};
 });
 // The Academy management gate is stricter than a plain permission check.
 if(has('academy.view')&&(au.master||has('academy.manage'))){
  try{const rs=au.master?[]:await ranks();const rank=rs.find(r=>String(r.id)===String(au.user.rank)||r.name===au.user.rank);
   add('academy',academyCanManage(au,rank),()=>count(env,'lspd_academy_passes',{active:'eq.true'}));
  }catch(e){fail('academy',e);}
 }
 // Bound fan-out to avoid spiking the small Supabase instance. No background refresh or shared promises.
 for(let i=0;i<jobs.length;i+=3)await Promise.all(jobs.slice(i,i+3).map(fn=>fn()));
 return {cards,errors,issues,fallbacks,access:{presence:has('patrols.view'),hours:has('duty.manage')},updatedAt:new Date().toISOString()};
}
