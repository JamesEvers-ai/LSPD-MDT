import {db} from './supabase.js';
import {id,text,recordError} from './api-access.js';
export const TEMPLATE='lspd_academy_pass_templates';
export const PASS='lspd_academy_passes';
export const templateCols='id,rank_id,title,steps,active,version,created_by,updated_at';
export const findRank=(ranks,value)=>ranks.find(r=>String(r.id)===String(value))||ranks.find(r=>r.name===value);
export function rankAllows(ranks,userRank,required){
 if(!required)return true; // legacy individual pass
 const actual=findRank(ranks,userRank),needed=findRank(ranks,required);
 return !!(actual&&needed&&actual.level!=null&&needed.level!=null&&Number.isFinite(Number(actual.level))&&Number.isFinite(Number(needed.level))&&Number(actual.level)>=Number(needed.level));
}
export function decoratePass(p,ranks,userRank){const rank=findRank(ranks,p.rank_id);return {...p,rank_name:rank?.name||(p.rank_id?'Unbekannter Rang':'Individueller Pass'),rank_level:rank?.level??null,current_rank:!!rank&&String(rank.id)===String(findRank(ranks,userRank)?.id),rank_available:userRank==null?null:rankAllows(ranks,userRank,p.rank_id)};}
export async function allPassRows(env,table,query){const rows=[];for(let off=0;off<100000;off+=200){const page=await db(env,table,{query:{...query,limit:'200',offset:String(off)}});if(!Array.isArray(page))throw recordError('Ausbildungsdaten unvollständig.',502);rows.push(...page);if(page.length<200)return rows;}throw recordError('Zu viele Ausbildungsdaten. Bitte Mitarbeiter auswählen.',400);}
export async function provisionRankPasses(env,ranks,user){
 if(!user?.id||!user.active||!user.approved||!findRank(ranks,user.rank))return;
 const templates=(await allPassRows(env,TEMPLATE,{select:templateCols,active:'eq.true',order:'id.asc'})).filter(t=>t.active&&t.rank_id&&rankAllows(ranks,user.rank,t.rank_id));
 if(!templates.length)return;
 const existing=await allPassRows(env,PASS,{select:'id,template_id',user_id:'eq.'+user.id,order:'id.asc'});
 const seen=new Set(existing.map(p=>p.template_id)),now=new Date().toISOString();
 const rows=templates.filter(t=>!seen.has(t.id)).map(t=>({id:id('AP'),template_id:t.id,rank_id:t.rank_id,user_id:user.id,user_name:user.name,fto_id:null,fto_name:'',title:t.title,steps:t.steps.map(s=>({id:id('APS'),title:s.title,kind:s.kind,test_id:s.test_id||null,assigned_at:now})),active:true,created_by:t.created_by}));
 // Unique index + ignore-duplicates handles simultaneous page opens without resetting progress.
 for(let i=0;i<rows.length;i+=50)await db(env,PASS,{method:'POST',query:{on_conflict:'user_id,template_id'},body:rows.slice(i,i+50),prefer:'resolution=ignore-duplicates,return=minimal'});
}
export function normalizeTemplateSteps(steps,validId,bounded){
 if(!Array.isArray(steps)||steps.length<1||steps.length>40)throw recordError('Bitte 1 bis 40 Ausbildungsschritte hinterlegen.');
 return steps.map(s=>{if(!s||typeof s!=='object'||!['practical','qualification','test'].includes(s.kind))throw recordError('Ungültiger Ausbildungsschritt.');return {title:bounded(s.title,180),kind:s.kind,test_id:s.kind==='test'?validId(s.test_id):null};});
}
