import {db,dbCount,rpc} from './supabase.js';
import {allRows,rankRows} from './auth.js';
import {authz,effectivePermission} from './api-access.js';
import {primaryFor,leadershipScopes} from './organization-hierarchy.js';
import {academyCanManage} from './academy.js';

// Only aggregate data. The entry permission never replaces the source-module permissions.
export async function commandDispatch(method,args,env,token){
 if(method!=='getCommandCenter')return undefined;
 const au=await authz(env,token,'command.view');
 const has=p=>effectivePermission(au,p), both=(a,b)=>has(a)&&has(b);
 const cards={},errors=[];
 const jobs=[];
 const add=(name,allowed,fn)=>{if(!allowed)return;cards[name]=null;jobs.push(async()=>{try{cards[name]=await fn();}catch(e){errors.push(name);console.warn('Command Center metric unavailable',name,e?.code||e?.status||'');}});};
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
 add('registrations',au.master,()=>dbCount(env,'users',{approved:'eq.false',active:'eq.false'}));
 add('duty',has('patrols.view')||has('duty.manage'),()=>rpc(env,'lspd_command_duty_v83',{p_presence:has('patrols.view'),p_hours:has('duty.manage')}));
 add('vacations',both('vacations.view','vacations.manage'),()=>dbCount(env,'fib_vacations',{status:'eq.pending'}));
 add('bonuses',both('bonuses.view','bonuses.manage'),()=>rpc(env,'lspd_command_bonuses_v83'));
 add('accounting',has('accounting.view'),async()=>{const r=(await db(env,'fib_org_account',{query:{select:'balance',id:'eq.MAIN',limit:'1'}}))?.[0];return r?Number(r.balance):null;});
 add('applications',both('applications.view','applications.manage'),async()=>{
  let filter={status:'eq.pending'},scope='Gesamtes LSPD';
  if(!au.master){const [p,rs]=await Promise.all([db(env,'personnel',{query:{select:'department,unit,primary_division',user_id:'eq.'+au.user.id,limit:'1'}}),ranks()]);const rank=rs.find(r=>String(r.id)===String(au.user.rank)||r.name===au.user.rank)?.name||au.user.rank;const allowed=leadershipScopes(p?.[0]||{},rank);scope='Eigener Zuständigkeitsbereich';if(!allowed.length)return {pending:0,scope};filter.target_organization=`in.(${allowed.map(v=>'"'+v+'"').join(',')})`;}
  return {pending:await dbCount(env,'lspd_applications',filter),scope};
 });
 // The Academy management gate is stricter than a plain permission check.
 if(has('academy.view')&&(au.master||has('academy.manage'))){
  try{const rs=au.master?[]:await ranks();const rank=rs.find(r=>String(r.id)===String(au.user.rank)||r.name===au.user.rank);
   add('academy',academyCanManage(au,rank),()=>dbCount(env,'lspd_academy_passes',{active:'eq.true'}));
  }catch{errors.push('academy');}
 }
 // Bound fan-out to avoid spiking the small Supabase instance. No background refresh or shared promises.
 for(let i=0;i<jobs.length;i+=3)await Promise.all(jobs.slice(i,i+3).map(fn=>fn()));
 return {cards,errors,access:{presence:has('patrols.view'),hours:has('duty.manage')},updatedAt:new Date().toISOString()};
}
