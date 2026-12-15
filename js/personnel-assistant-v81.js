/* One shared, lazy-loaded form for the master-only personnel workflows. */
(()=>{'use strict';
 const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const toast=(type,title,message='')=>window.FIB_MDT_NOTIFICATIONS?.show(type,title,message);
 const today=()=>new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Vienna',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
 const opt=(items,value)=>items.map(x=>`<option value="${esc(x.value)}" ${String(x.value)===String(value)?'selected':''}>${esc(x.label)}</option>`).join('');
 const field=(label,content)=>`<label class="pa81-field"><span>${label}</span>${content}</label>`;
 const input=(key,value,type='text',extra='')=>`<input name="${key}" type="${type}" value="${esc(value)}" ${extra}>`;
 const select=(key,items,value)=>`<select name="${key}">${opt(items,value)}</select>`;
 const orgs=(items,value)=>[{value:'',label:'Keine Zuordnung'},...([...new Set([...items,...(value&&!items.includes(value)?[value]:[])])].map(x=>({value:x,label:x})))];
 async function mount(panel,{uid,token,operation='promotion',onSaved=()=>{},onTerminate=null}){
  if(!panel)return;panel.innerHTML='<p role="status">Personaldaten werden geladen …</p>';
  let d;try{d=await window.runServer('getPersonnelAssistant',token,uid);}catch(e){if(panel.isConnected){panel.textContent=e.message;toast("error","Personalassistent",e.message);}return;}
  if(!panel.isConnected)return;
  if(!d?.expected||!Array.isArray(d.ranks)||!Array.isArray(d.organizations)||!Array.isArray(d.divisionAssignments)){panel.textContent="Personaldaten konnten nicht vollständig geladen werden. Bitte erneut öffnen.";return;}
  const p=d.expected, current=d.ranks.find(r=>String(r.id)===p.rank||r.name===p.rank);
  const hire=operation==='hire';
  if(d.terminated||(!hire&&(!p.active||!p.approved))||(hire&&(p.active||p.approved))){panel.textContent='Dieser Vorgang ist für den aktuellen Personalstatus nicht verfügbar.';return;}
  function draw(op){
   const promotion=op==='promotion';const title=hire?'Einstellung':promotion?'Beförderung':'Versetzung';
   const ranks=hire?d.ranks.filter(r=>r.active!==false&&r.name!=='Suspended'):promotion?d.ranks.filter(r=>r.active!==false&&r.name!=='Suspended'&&current&&Number(r.level)>Number(current.level)):current?[current]:[];
   const defaultRank=hire?(ranks.find(r=>r.name==='Rookie')?.id||''):promotion?'':current?.id;
   panel.innerHTML=`<div class="pa81"><header><small>PERSONALVERWALTUNG · MASTER</small><h3 style="color:#fff!important;">${title} · ${esc(d.name)}</h3><p>${esc(current?.name||'Noch kein Dienstgrad')} · ${esc(p.service_number||'Keine Dienstnummer')} · ${esc(p.department||'Keine Abteilung')}</p></header>
   ${hire?'':`<nav aria-label="Personalvorgang"><button type="button" data-op="promotion" aria-pressed="${promotion}">Beförderung</button><button type="button" data-op="transfer" aria-pressed="${!promotion}">Versetzung</button>${onTerminate?'<button type="button" data-op="termination">Austritt / Kündigung</button>':''}</nav>`}
   ${promotion?'<details class="pa81-note" id="promotionRankPass87"><summary>Ausbildungsstand vor Beförderung</summary><div></div></details>':''}
   ${d.onDuty?'<div class="pa81-note">Mitarbeiter ist im Dienst. Bitte vor der Durchführung außer Dienst setzen und den Assistenten erneut öffnen.</div>':''}
   <form><div class="pa81-grid">
   ${field(hire?'Einstellungsrang':promotion?'Neuer Dienstgrad':'Dienstgrad (unverändert)',select('rankId',[...((hire||promotion)?[{value:'',label:'Bitte Dienstgrad auswählen'}]:[]),...ranks.map(r=>({value:r.id,label:r.name}))],defaultRank))}
   ${field('Grand-RP-Spieler-ID',input('playerId',p.player_id,'text',`required inputmode="numeric" maxlength="15" ${p.player_id?'readonly':''}`))}
   ${field('Callsign · bitte prüfen',input('callSign',p.call_sign,'text','required maxlength="80"'))}
   ${hire?field('Eintrittsdatum',input('entryDate',p.entry_date||today(),'date','required')):''}
   ${promotion?'<div class="pa81-note">Die bisherige Organisation bleibt unverändert.</div>':field('Abteilung / Division',select('department',orgs(d.organizations,p.department),p.department))+field('Einheit',select('unit',orgs(d.organizations,p.unit),p.unit))+field('Zusätzliche Division',select('primaryDivision',orgs(d.divisionAssignments,p.primary_division),p.primary_division))}
   ${op!=='transfer'?field('Wunschdienstnummer (optional)',input('requestedNumber','','text','inputmode="numeric" maxlength="5" placeholder="Leer = automatisch bei Bedarf"')):''}
   ${op!=='transfer'&&p.service_number?field('Alte Dienstnummer gültig seit (optional)',input('oldIssuedOn','','date')):''}
   </div>${field('Begründung / Personalhistorie','<textarea name="reason" required maxlength="1000" rows="3"></textarea>')}
   <div class="pa81-note"><strong>Was wird gespeichert?</strong><p>${hire?'Accountfreigabe, Personalzuordnung, Dienstgrad, Eintrittsdatum und Dienstnummer.':promotion?'Neuer Rang und Callsign; eine gültige Dienstnummer bleibt erhalten, andernfalls wird eine freie Nummer vergeben.':'Neue Organisationszuordnung und Callsign. Rang und Dienstnummer bleiben erhalten.'} Die bestehenden Freigaberegeln werden beim nächsten Abruf anhand der neuen Daten ausgewertet. Personalhistorie und persönliche Benachrichtigung werden automatisch erstellt.</p>${hire?'<p>Ausbildung: Inhalte und personenbezogene Freigaben werden anschließend in der Police Academy verwaltet. Bestehende Rangfreigaben gelten automatisch.</p>':''}</div>
   <label class="pa81-confirm"><input type="checkbox" required name="confirm"> Ich habe die Angaben geprüft und möchte den Vorgang verbindlich ausführen.</label>
   <button class="pa81-primary" type="submit" ${d.onDuty||!ranks.length?'disabled':''}>${title} verbindlich durchführen</button><p role="status" class="pa81-message"></p></form></div>`;
   panel.querySelectorAll('[data-op]').forEach(b=>b.onclick=()=>b.dataset.op==='termination'?onTerminate?.():draw(b.dataset.op));
   const passes=panel.querySelector('#promotionRankPass87');if(passes)passes.addEventListener('toggle',()=>{if(passes.open&&!passes.dataset.loaded){passes.dataset.loaded='1';window.LSPDRankPassports87?.mount(passes.querySelector('div'),{uid,token});}});
   const form=panel.querySelector('form'),submit=form.querySelector('button[type=submit]'),msg=form.querySelector('.pa81-message');let busy=false;
   if(!promotion&&!hire&&current)form.elements.rankId.value=String(current.id);
   form.onsubmit=async ev=>{ev.preventDefault();if(busy||!form.reportValidity())return;
    const f=Object.fromEntries(new FormData(form));const data={...f,operation:op,expected:p,department:promotion?p.department:f.department,unit:promotion?p.unit:f.unit,primaryDivision:promotion?p.primary_division:f.primaryDivision};
    if(!data.rankId){msg.textContent='Bitte einen Dienstgrad auswählen.';toast('error','Personalassistent',msg.textContent);return;}
    if(op==='transfer'&&!data.department){msg.textContent='Bitte eine Abteilung auswählen.';toast('error','Personalassistent',msg.textContent);return;}
    busy=true;submit.disabled=true;panel.querySelectorAll('[data-op]').forEach(b=>b.disabled=true);msg.textContent='Vorgang wird gespeichert …';
    try{const result=await window.runServer('applyPersonnelAssistant',token,uid,data);if(!result?.success)throw Error('Speicherung nicht bestätigt. Bitte neu laden.');if(!panel.isConnected)return;
     panel.innerHTML=`<div class="pa81"><header><small>VORGANG ABGESCHLOSSEN</small><h3 style="color:#fff!important;">${title} erfolgreich gespeichert</h3></header><dl><dt>Dienstgrad</dt><dd>${esc(result.rank)}</dd><dt>Dienstnummer</dt><dd>${esc(result.number||'—')}</dd><dt>Callsign</dt><dd>${esc(result.callSign)}</dd><dt>Organisation</dt><dd>${esc([result.department,result.unit,result.primaryDivision].filter(Boolean).join(' / '))}</dd></dl>${result.issue?.discord_text?'<label class="pa81-field"><span>Discord-Vorlage · Dienstnummernvergabe</span><textarea rows="8" readonly class="pa81-discord">'+esc(result.issue.discord_text)+'</textarea></label><button type="button" class="pa81-primary" data-copy>Discord-Nachricht kopieren</button><p role="status" class="pa81-copy-message"></p>':'<p>Keine neue Dienstnummer erforderlich.</p>'}<p>Personalhistorie und Benachrichtigung wurden gespeichert.</p></div>`;
     const copy=panel.querySelector('[data-copy]');if(copy)copy.onclick=async()=>{try{await navigator.clipboard.writeText(result.issue.discord_text);panel.querySelector('.pa81-copy-message').textContent='Kopiert.';}catch{panel.querySelector('textarea').select();panel.querySelector('.pa81-copy-message').textContent='Bitte markierten Text manuell kopieren.';}};
     toast("success",title+" gespeichert");onSaved(result);
    }catch(e){if(panel.isConnected){msg.textContent=e.message||'Speichern fehlgeschlagen. Bitte prüfen und erneut versuchen.';toast('error','Personalassistent',msg.textContent);submit.disabled=false;panel.querySelectorAll('[data-op]').forEach(b=>b.disabled=false);}}finally{busy=false;}
   };
   window.FIB_MDT_SELECTS?.refresh?.(panel);
  }
  draw(operation);
 }
 window.LSPDPersonnelAssistant81={mount};
})();
