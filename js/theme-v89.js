(() => {
 'use strict';
 const key='lspd.mdt.theme.v1';
 const root=document.documentElement;
 let current='light';
 try{if(localStorage.getItem(key)==='dark')current='dark';}catch{}
 function apply(value,persist=true){
  current=value==='dark'?'dark':'light';root.dataset.lspdTheme=current;
  if(persist)try{localStorage.setItem(key,current);}catch{}
  document.querySelectorAll('[data-lspd-theme-toggle]').forEach(b=>{
   b.setAttribute('aria-pressed',String(current==='dark'));
   b.setAttribute('title',current==='dark'?'Zum Hellmodus wechseln':'Zum Dunkelmodus wechseln');
   b.setAttribute('aria-label',current==='dark'?'Zum Hellmodus wechseln':'Zum Dunkelmodus wechseln');
   const label=b.querySelector('[data-theme-label]');if(label)label.textContent=current==='dark'?'Hellmodus':'Dunkelmodus';
   else b.textContent=current==='dark'?'Hellmodus':'Dunkelmodus';
  });
 }
 apply(current,false);
 document.addEventListener('DOMContentLoaded',()=>apply(current,false),{once:true});
 document.addEventListener('click',e=>{if(e.target.closest?.('[data-lspd-theme-toggle]'))apply(current==='dark'?'light':'dark');});
 window.addEventListener('storage',e=>{if(e.key===key)apply(e.newValue,false);});
})();
