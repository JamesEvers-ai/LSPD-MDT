import {db} from './supabase.js';
import {rankRows} from './auth.js';
import {memberOf,selectableOrganizations} from './organization-hierarchy.js';
import {authz,effectivePermission,recordError} from './api-access.js';
const types={regulation:{table:'lspd_service_regulations',view:'regulations.view',manage:'regulations.manage',status:'published'},announcement:{table:'fib_announcements',view:'announcements.view',manage:'announcements.manage',status:'active'}};
const safeId=x=>typeof x==='string'&&/^[A-Za-z0-9_-]{1,100}$/.test(x);
export const distributionColumns='distribution,document_revision';
export const documentPolicy=r=>r?.distribution??{};
export const revision=r=>String(r?.document_revision||r?.version||r?.updated_at||'');
export async function normalizeDistribution(env,value){
 if(!value||typeof value!=='object'||Array.isArray(value))throw recordError('Ungültige Dokumentfreigabe.');
 const array=(v)=>{if(v===undefined)return [];if(!Array.isArray(v)||v.length>100||v.some(x=>typeof x!=='string'))throw recordError('Ungültige Zielgruppe.');return [...new Set(v)];};
 const ranks=array(value.rank_ids),orgs=array(value.organizations);
 if(ranks.some(x=>!safeId(x))||orgs.some(x=>!selectableOrganizations.includes(x)))throw recordError('Unbekannte Zielgruppe.');
 if(ranks.length){const valid=new Set((await rankRows(env)).map(r=>String(r.id)));if(ranks.some(x=>!valid.has(x)))throw recordError('Unbekannter Dienstgrad.');}
 let effective_at=null;if(value.effective_at){if(typeof value.effective_at!=='string'||!Number.isFinite(Date.parse(value.effective_at)))throw recordError('Ungültiger Veröffentlichungszeitpunkt.');effective_at=new Date(value.effective_at).toISOString();}
 return {rank_ids:ranks,organizations:orgs,effective_at,requires_ack:value.requires_ack===true};
}
export function audienceContext(env,au){
 let rank,person;
 return {au,rank:()=>rank??=(async()=>{const r=(await rankRows(env)).find(x=>String(x.id)===String(au.user.rank)||x.name===au.user.rank);return String(r?.id||au.user.rank||'');})(),person:()=>person??=(async()=> (await db(env,'personnel',{query:{select:'department,unit,primary_division',user_id:'eq.'+au.user.id,limit:'1'}}))?.[0]||{})()};
}
export async function documentVisible(row,type,ctx,now=Date.now()){
 if(!row||row.status!==types[type].status)return false;
 const p=documentPolicy(row);if(typeof p!=="object"||Array.isArray(p)||(p.rank_ids!==undefined&&!Array.isArray(p.rank_ids))||(p.organizations!==undefined&&!Array.isArray(p.organizations)))return false;if(p.effective_at&&(!Number.isFinite(Date.parse(p.effective_at))||Date.parse(p.effective_at)>now))return false;
 if(ctx.au.master)return true;
 if(p.rank_ids?.length&&!p.rank_ids.includes(await ctx.rank()))return false;
 if(p.organizations?.length){const person=await ctx.person();if(!p.organizations.some(org=>selectableOrganizations.includes(org)&&memberOf(person,org)))return false;}
 return true;
}
// Filter before pagination, including targeted rows between visible records.
export async function visibleDocuments(env,type,query,ctx,{offset=0,limit=51,manage=false}={}){
 const t=types[type];if(manage)return await db(env,t.table,{query:{...query,offset:String(offset),limit:String(limit)}})||[];
 const result=[];let skipped=0;const batchSize=Math.max(10,Math.min(200,limit));
 for(let rawOffset=0;;rawOffset+=batchSize){const rows=await db(env,t.table,{query:{...query,offset:String(rawOffset),limit:String(batchSize)}})||[];
  for(const row of rows){if(await documentVisible(row,type,ctx)){if(skipped++<offset)continue;result.push(row);if(result.length>=limit)return result;}}
  if(rows.length<batchSize)break;
 }
 return result;
}
export async function documentAcknowledgements(env,type,rows,ctx){
 const required=[];for(const row of rows)if(documentPolicy(row).requires_ack&&await documentVisible(row,type,ctx))required.push(row);
 if(!required.length)return rows;
 const ids=required.map(r=>String(r.id)).filter(safeId);if(!ids.length)return rows;
 const receipts=await db(env,'lspd_document_acknowledgements',{query:{select:'document_id,revision,acknowledged_at',document_type:'eq.'+type,user_id:'eq.'+ctx.au.user.id,document_id:`in.(${ids.join(',')})`,revision:`in.(${[...new Set(required.map(revision).filter(safeId))].join(',')})`,limit:'1000'}})||[];
 const byKey=new Map(receipts.map(r=>[r.document_id+':'+r.revision,r.acknowledged_at]));
 const eligible=new Set(required.map(r=>r.id));return rows.map(r=>eligible.has(r.id)?{...r,acknowledgement:{required:true,at:byKey.get(r.id+':'+revision(r))||null}}:r);
}
export async function documentDispatch(method,args,env,token){
 if(!['getDocumentDistributionOptions','acknowledgeDocument','getDocumentAcknowledgements'].includes(method))return undefined;
 const d=args[1]||{},type=d.type,t=Object.hasOwn(types,type)?types[type]:null;if(!t)throw recordError('Unbekannte Dokumentart.');const au=await authz(env,token,t.view),manage=effectivePermission(au,t.manage);
 if(method==='getDocumentDistributionOptions'){if(!manage)throw recordError('Keine Verwaltungsberechtigung.',403);return {ranks:(await rankRows(env)).map(({id,name})=>({id,name})),organizations:selectableOrganizations};}
 if(method==='getDocumentAcknowledgements'&&!manage)throw recordError('Keine Verwaltungsberechtigung.',403);
 if(!safeId(d.id))throw recordError('Ungültige Dokument-ID.');
 const row=(await db(env,t.table,{query:{select:'id,status,'+distributionColumns,id:'eq.'+d.id,limit:'1'}}))?.[0];if(!row)throw recordError('Dokument nicht gefunden.',404);
 if(method==='acknowledgeDocument'&&!await documentVisible(row,type,audienceContext(env,au)))throw recordError('Dokument nicht gefunden.',404);
 const rev=revision(row);if(!rev||d.revision!==rev)throw recordError('Das Dokument wurde geändert. Bitte erneut öffnen.',409);
 if(method==='getDocumentAcknowledgements'){
  return {items:await db(env,'lspd_document_acknowledgements',{query:{select:'user_id,user_name,acknowledged_at',document_type:'eq.'+type,document_id:'eq.'+row.id,revision:'eq.'+rev,order:'acknowledged_at.desc',limit:'500'}})||[]};
 }
 if(!documentPolicy(row).requires_ack)throw recordError('Keine Lesebestätigung für dieses Dokument möglich.',403);
 await db(env,'lspd_document_acknowledgements',{method:'POST',body:{document_type:type,document_id:row.id,revision:rev,user_id:String(au.user.id),user_name:au.user.name||''},prefer:'resolution=ignore-duplicates,return=minimal'});return {success:true};
}
// Shared notification rows contain no document content; always re-check current visibility and revision.
export async function filterDocumentNotices(env,rows,au){
 const ctx=audienceContext(env,au),allowed=new Set();
 for(const [type,t] of Object.entries(types)){
  const ids=[...new Set(rows.filter(r=>r.document_type===type&&safeId(r.document_id)).map(r=>r.document_id))];if(!ids.length||!effectivePermission(au,t.view))continue;
  const docs=await db(env,t.table,{query:{select:'id,status,'+distributionColumns,id:`in.(${ids.join(',')})`,limit:String(ids.length)}})||[];
  for(const row of docs)if(await documentVisible(row,type,ctx))allowed.add(type+':'+row.id+':'+revision(row));
 }
 return rows.filter(r=>!r.document_type||allowed.has(r.document_type+':'+r.document_id+':'+r.document_revision));
}
