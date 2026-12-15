(() => {
 'use strict';
 const roles=[['dispatch','Dispatch'],['negotiation_1','Verhandlung 1'],['negotiation_2','Verhandlung 2'],['tactical_lead','EL Taktik'],['pursuit_lead','EL Verfolgung'],['incident_lead','Gesamt-EL']];
 let refreshCurrent=()=>{};
 function mount(root,lifecycle,getToken){
  if(!root)return;
  let alive=true,model=null,loading=false,saving=false,editing=null,loadSerial=0;
  const notify=(kind,message)=>window.FIB_MDT_NOTIFICATIONS?.[kind]?.('Leitstellenbesetzung',message);
  const el=(tag,cls,txt)=>{const n=document.createElement(tag);if(cls)n.className=cls;if(txt!==undefined)n.textContent=txt;return n;};
  const head=el('div','dispatch-staffing-heading');head.append(el('strong','','Leitstellenbesetzung'));const meta=el('small','','Wird geladen …');head.append(meta);
  const grid=el('div','dispatch-staffing-grid'),editor=el('div','dispatch-staffing-editor'),notice=el('div','dispatch-staffing-notice');notice.setAttribute('role','status');editor.hidden=true;root.replaceChildren(head,grid,notice,editor);
  function button(label,fn,cls='dispatch-staffing-action'){const b=el('button',cls,label);b.type='button';b.addEventListener('click',fn);return b;}
  function canEdit(role){return !!model&&(model.master||(role==='dispatch'?(model.canClaim||model.ownDispatch):model.canManage));}
  function close(){editing=null;editor.hidden=true;editor.replaceChildren();}
  function render(){
   if(!alive||!model)return;
   meta.textContent=model.master?'Masterzugriff':model.ownDispatch?'Du bist im Dispatch':model.canClaim?'Dispatch frei':'Nur Lesezugriff';
   grid.replaceChildren();
   for(const [role,label] of roles){const slot=model.slots[role];const b=button('',()=>open(role,label),'dispatch-staffing-slot');b.dataset.role=role;b.classList.toggle('is-dispatch',role==='dispatch');b.classList.toggle('is-assigned',!!slot);b.disabled=saving||!canEdit(role);b.setAttribute('aria-label',`${label}: ${slot?.name||'Nicht besetzt'}`);b.setAttribute('aria-expanded',String(editing?.role===role));b.append(el('span','dispatch-staffing-label',label),el('span','dispatch-staffing-name',slot?slot.name+(slot.available?'':' · inaktiv'):'Nicht besetzt'));if(slot?.callSign)b.append(el('small','dispatch-staffing-callsign',slot.callSign));grid.append(b);}
  }
  async function refresh(){
   if(!alive||loading||saving)return;loading=true;const serial=++loadSerial;
   try{const data=await window.runServer('getDispatchStaffing',getToken());if(!alive||serial!==loadSerial)return;
    if(editing&&data.version!==editing.version){close();notify('info','Die Besetzung wurde geändert. Bitte erneut auswählen.');}
    const changed=!model||JSON.stringify(data)!==JSON.stringify(model);model=data;notice.textContent='';if(changed)render();
   }catch(e){if(!alive)return;notice.textContent=e.message||'Besetzung konnte nicht geladen werden.';if(!model)meta.textContent='Nicht verfügbar';else{model=null;close();grid.replaceChildren();} }
   finally{loading=false;}
  }
  async function save(role,userId,version){
   if(saving||!alive)return;saving=true;++loadSerial;render();for(const b of editor.querySelectorAll('button,select'))b.disabled=true;
   try{const data=await window.runServer('setDispatchStaffing',getToken(),{role,userId,version});if(!alive)return;model=data;close();notify('success',userId?'Position erfolgreich besetzt.':'Position freigegeben.');}
   catch(e){if(!alive)return;notify('error',e.message||'Besetzung konnte nicht gespeichert werden.');if(e.status===409||e.status===403)close();}
   finally{saving=false;if(alive){render();for(const b of editor.querySelectorAll('button,select'))b.disabled=false;refresh();}}
  }
  async function open(role,label){
   if(!model||!canEdit(role)||saving)return;if(editing?.role===role){close();render();return;}
   close();const context={role,version:model.version};editing=context;editor.hidden=false;editor.append(el('strong','',label));render();
   const cancel=button('Abbrechen',()=>{close();render();});
   if(role==='dispatch'&&!model.master){
    const claim=model.canClaim;editor.append(el('p','',claim?'Dispatch selbst übernehmen.':'Dispatch freigeben. Die übrigen Positionen bleiben bestehen.'),button(claim?'Übernehmen':'Freigeben',()=>save(role,claim?currentId():null,context.version),'dispatch-staffing-action primary'),cancel);return;
   }
   const status=el('small','','Mitarbeiter werden geladen …');editor.append(status,cancel);
   try{const options=await window.runServer('getDispatchStaffingOptions',getToken());if(!alive||editing!==context)return;
    const select=el('select','dispatch-staffing-select');select.setAttribute('data-fib-select-native-only','');select.setAttribute('aria-label',`${label} – Mitarbeiter`);const free=el('option','','Nicht besetzt');free.value='';select.append(free);
    for(const user of options){const option=el('option','',user.name);option.value=user.id;select.append(option);}
    const assigned=model.slots[role];if(assigned&&!options.some(u=>u.id===assigned.id)){const opt=el('option','',assigned.name+' · nicht verfügbar');opt.value=assigned.id;opt.disabled=true;select.append(opt);}
    select.value=assigned?.id||'';status.remove();editor.insertBefore(select,cancel);editor.insertBefore(button('Speichern',()=>save(role,select.value||null,context.version),'dispatch-staffing-action primary'),cancel);select.focus();
   }catch(e){if(alive&&editing===context){status.textContent=e.message||'Mitarbeiter konnten nicht geladen werden.';notify('error',status.textContent);}}
  }
  // Server explicitly provides the authenticated account ID, never inferred from names.
  function currentId(){return model.viewerId;}
  refreshCurrent=refresh;refresh();const timer=setInterval(()=>{if(!document.hidden)refresh();},10000);
  lifecycle?.addCleanup(()=>{alive=false;clearInterval(timer);if(refreshCurrent===refresh)refreshCurrent=()=>{};});
 }
 window.LSPDDispatchStaffing={mount,refresh:()=>refreshCurrent()};
})();
