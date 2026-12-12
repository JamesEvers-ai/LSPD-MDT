import {db} from './supabase.js';
import {authz,effectivePermission,recordError} from './api-access.js';
import {audienceContext,documentVisible,distributionColumns} from './document-distribution.js';
import {academyDispatch} from './academy.js';
const normalize=v=>String(v??'').normalize('NFKD').replace(/\p{M}/gu,'').toLocaleLowerCase('de');
export const searchTerms=q=>normalize(q).split(/[^\p{L}\p{N}]+/u).filter(Boolean).slice(0,8);
const matches=(terms,...values)=>{const s=normalize(values.join(' '));return terms.every(t=>s.includes(t));};
const result=(page,r,title,detail='',filter=title)=>({page,id:String(r.id),title:String(title||'Ohne Titel'),detail:String(detail||''),filter:String(filter||'')});
// Metadata only, no documents, private notes, question answers or generic service-role search.
export async function searchMDT(env,token,options={},recordTypes=()=>[]){
 const au=await authz(env,token),raw=String(options?.query??'').trim();
 if(raw.length<2||raw.length>100)throw recordError('Bitte 2 bis 100 Zeichen eingeben.');
 const terms=searchTerms(raw);if(!terms.length)throw recordError('Bitte einen Suchbegriff eingeben.');
 const ctx=audienceContext(env,au),tasks=[];
 const add=(page,permission,read)=>{if(effectivePermission(au,permission))tasks.push([page,read]);};
 // Keep the search on currently published material, even for managers. The respective
 // administration views continue to expose drafts only to their authorized managers.
 for(const [page,type,table,permission,status] of [['regulations','regulation','lspd_service_regulations','regulations.view','published'],['announcements','announcement','fib_announcements','announcements.view','active']]){
  add(page,permission,async()=>{
   const cat=type==='regulation'; const rows=await db(env,table,{query:{select:'id,title,status,'+(cat?'category,':'')+distributionColumns,status:'eq.'+status,order:'title.asc,id.asc',limit:'200'}})||[];
   const found=[];for(const r of rows){if(matches(terms,r.title,r.category)&&await documentVisible(r,type,ctx))found.push(result(page,r,r.title,r.category||'Veröffentlichte Mitteilung'));}
   return {items:found,limited:rows.length>=200};
  });
 }
 if(au.master||au.department)add('academy-documents','academy.view',async()=>{
  const r=await academyDispatch('academyGetData',[token,{page:'documents',mode:'learn'}],env,token);const rows=r.documents||[];
  return {items:rows.filter(x=>matches(terms,x.title,x.category)).map(x=>result('academy-documents',x,x.title,x.category)),limited:rows.length>=200};
 });
 add('officers','officers.view',async()=>{
  const [users,people]=await Promise.all([db(env,'users',{query:{select:'id,name,username',active:'eq.true',approved:'eq.true',order:'name.asc,id.asc',limit:'200'}}),db(env,'personnel',{query:{select:'user_id,service_number,call_sign',order:'user_id.asc',limit:'200'}})]);
  const byId=new Map((people||[]).map(p=>[String(p.user_id),p]));
  const items=(users||[]).flatMap(u=>{const p=byId.get(String(u.id))||{};return matches(terms,u.name,u.username,p.service_number,p.call_sign)?[result('officers',u,u.name||u.username,[p.service_number,p.call_sign].filter(Boolean).join(' · '),u.name||u.username)]:[];});
  return {items,limited:(users||[]).length>=200||(people||[]).length>=200};
 });
 const types=recordTypes(au);
 if(types.length)add('records','records.view',async()=>{
  const rows=await db(env,'fib_records',{query:{select:'id,case_number,type,title,status',type:`in.(${types.join(',')})`,status:'in.(open,in_progress,closed)',order:'updated_at.desc,id.asc',limit:'200'}})||[];
  return {items:rows.filter(r=>matches(terms,r.title,r.case_number)).map(r=>({...result('records',r,r.title,r.case_number,r.case_number||r.title),tab:r.type==='doc'?'ia':r.type==='director'?'highcommand':r.type})),limited:rows.length>=200};
 });
 const settled=await Promise.allSettled(tasks.map(([,read])=>read()));const items=[],unavailable=[],limited=[];
 settled.forEach((s,i)=>{const page=tasks[i][0];if(s.status==='rejected'){unavailable.push(page);return;}const r=s.value;if(r.limited||r.items.length>12)limited.push(page);const phrase=normalize(raw);const relevance=x=>normalize(x.title)===phrase?3:normalize(x.title).includes(phrase)?2:normalize(x.detail).includes(phrase)?1:0;items.push(...r.items.sort((a,b)=>relevance(b)-relevance(a)).slice(0,12));});
 return {items,unavailable,limited, searched:tasks.map(([page])=>page)};
}
