/* Shared rank passport cards. v88 keeps successful reads only in the open-file view. */
(()=>{'use strict';
 const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 function card(p){const pc=p.total?Math.round(p.completed/p.total*100):0;return `<strong>${esc(p.title)}</strong><span>${esc(p.rank_name||'Individueller Pass')}${p.current_rank?' · Aktueller Rang':''}${p.rank_available===false&&p.rank_id?' · Höherer Rang / Historie':''}</span><span>${p.completed} / ${p.total} abgeschlossen${p.active?'':' · Archiviert'}</span><span class="rank87-progress"><span style="width:${pc}%"></span></span>`;}
 async function mount(el,{uid,token,cache=new Map()}){
  let offset=0,sequence=0;
  const call=(m,d)=>window.runServer(m,token,d);
  function read(key,m,d){
   const entry=cache.get(key);if(entry&&(entry.pending||entry.expiresAt>Date.now()))return entry.promise;
   const next={pending:true,expiresAt:0,promise:null};
   next.promise=Promise.resolve().then(()=>call(m,d)).then(value=>{next.pending=false;next.expiresAt=Date.now()+20000;return value;},error=>{if(cache.get(key)===next)cache.delete(key);throw error;});
   cache.set(key,next);return next.promise;
  }
  function toast(title,message){window.FIB_MDT_NOTIFICATIONS?.error(title,message);}
  async function load(){
   const n=++sequence,page=offset;el.textContent='Ausbildungspässe werden geladen …';
   try{
    const d=await read(`list:${uid}:${page}`,'academyPassList',{mode:'personnel',userId:uid,offset:page});
    if(!el.isConnected||n!==sequence)return;
    const items=d.items||[],done=items.filter(p=>p.total>0&&p.completed===p.total).length;
    const groups=new Map();for(const p of items){const name=p.rank_name||'Individueller Pass';if(!groups.has(name))groups.set(name,[]);groups.get(name).push(p);}
    const cards=[...groups].map(([rank,rows])=>`<section class="rank88-group"><h4>${esc(rank)}${rows.some(p=>p.current_rank)?' <span>Aktueller Rang</span>':''}</h4>${rows.map(p=>`<details class="rank87-card" data-id="${esc(p.id)}"><summary>${card(p)}</summary><div class="rank87-steps">Ausbildungsschritte werden beim Öffnen geladen.</div></details>`).join('')}</section>`).join('');
    el.innerHTML=(items.length?`<div class="rank88-overview"><span><strong>${items.length}</strong> Pässe${page||d.hasMore?' auf dieser Seite':''}</span><span><strong>${done}</strong> abgeschlossen</span><span><strong>${items.length-done}</strong> offen / ohne Abschluss</span></div>${cards}`:'<p>Keine Ausbildungspässe vorhanden.</p>')+`<div class="rank87-nav" ${!page&&!d.hasMore?'hidden':''}><button data-prev ${page===0?'disabled':''}>Zurück</button><button data-next ${!d.hasMore?'disabled':''}>Weiter</button></div>`;
    el.querySelector('[data-prev]').onclick=()=>{offset=Math.max(0,offset-50);load();};el.querySelector('[data-next]').onclick=()=>{offset+=50;load();};
    el.querySelectorAll('details').forEach(x=>x.addEventListener('toggle',async()=>{
     if(!x.open||x.dataset.loaded||x.dataset.loading)return;
     x.dataset.loading='1';const dest=x.querySelector('.rank87-steps');
     try{
      const p=await read(`detail:${uid}:${x.dataset.id}`,'academyPassDetail',{id:x.dataset.id});if(!x.isConnected||n!==sequence)return;
      dest.innerHTML=p.steps.map(s=>`<div>${s.completed_at?'✓':'○'} ${esc(s.title)}${s.completed_at?' · '+esc(new Date(s.completed_at).toLocaleDateString('de-AT')):''}</div>`).join('')+`<small>FTO: ${esc(p.fto_name||'Nicht zugewiesen')}</small>`;x.dataset.loaded='1';
     }catch(e){if(x.isConnected&&n===sequence){dest.textContent=e.message||'Ausbildungsschritte nicht verfügbar. Zum erneuten Versuch schließen und öffnen.';toast('Ausbildungsschritt',dest.textContent);}}
     finally{delete x.dataset.loading;}
    }));
   }catch(e){if(el.isConnected&&n===sequence){el.textContent=e.message||'Ausbildungspässe nicht verfügbar.';const retry=document.createElement('button');retry.type='button';retry.textContent='Erneut versuchen';retry.onclick=load;el.append(' ',retry);toast('Ausbildung',e.message||'Ausbildungspässe nicht verfügbar.');}}
  }
  return load();
 }
 window.LSPDRankPassports87={card,mount};
})();
