/* Shared single-select enhancement. The native select remains the source of truth. */
(function () {
  'use strict';
  if (window.FIB_MDT_SELECTS) return;
  const states = new WeakMap();
  let current = null, frame = 0, serial = 0;
  const labelFor = option => option ? option.label : 'Auswählen';
  const disabled = s => s.select.matches(':disabled');
  function sync(s) {
    const {select, trigger, label} = s;
    label.textContent = select.selectedIndex < 0 ? select.dataset.placeholder || 'Auswählen' : labelFor(select.options[select.selectedIndex]);
    trigger.title = label.textContent;
    trigger.disabled = disabled(s);
    const hidden = select.hidden || getComputedStyle(select).display === 'none';
    if (s.wrapper.hidden !== hidden) s.wrapper.hidden = hidden;
    trigger.setAttribute('aria-required', String(select.required));
    if (current === s) {
      if (disabled(s)) close();
      else { const scroll = s.menu.scrollTop; build(s); position(); if (current === s) s.menu.scrollTop = scroll; }
    }
  }
  function queueSync(s) {
    if (s.queued) return;
    s.queued = true;
    queueMicrotask(() => {s.queued = false; if (s.select.isConnected) sync(s);});
  }
  function active(s, index, scroll = true) {
    s.active = index;
    for (const [i, node] of s.items) node.classList.toggle('active', i === index);
    const node = s.items.get(index);
    if (node) {
      s.trigger.setAttribute('aria-activedescendant', node.id);
      if (scroll) node.scrollIntoView({block:'nearest',inline:'nearest'});
    } else s.trigger.removeAttribute('aria-activedescendant');
  }
  function build(s) {
    const frag = document.createDocumentFragment();
    s.items = new Map();
    s.enabled = [];
    let lastGroup = null;
    Array.from(s.select.options).forEach((option,i) => {
      const group = option.parentElement.tagName === 'OPTGROUP' ? option.parentElement : null;
      if (option.hidden || group?.hidden) return;
      if (group && group !== lastGroup) {
        const heading = document.createElement('div');
        heading.className = 'fib-ui-select-group'; heading.textContent = group.label;
        heading.setAttribute('role','presentation'); frag.append(heading);
      }
      lastGroup = group;
      const item = document.createElement('div');
      item.className = 'fib-ui-select-option'; item.id = s.menu.id + '-' + i;
      item.dataset.index = i;
      item.setAttribute('role','option'); item.setAttribute('aria-selected',String(option.selected));
      item.setAttribute('aria-disabled',String(option.disabled || !!group?.disabled));
      item.classList.toggle('selected',option.selected);
      const text = document.createElement('span'); text.className='fib-ui-select-option-text'; text.textContent = labelFor(option); item.append(text);
      if (!option.disabled && !group?.disabled) s.enabled.push(i);
      s.items.set(i,item); frag.append(item);
    });
    if (!s.items.size) {const empty=document.createElement('div');empty.className='fib-ui-select-empty';empty.textContent='Keine Optionen verfügbar';frag.append(empty);}
    s.menu.replaceChildren(frag);
    s.naturalWidth = null;
    active(s,s.enabled.includes(s.active) ? s.active : s.enabled.includes(s.select.selectedIndex) ? s.select.selectedIndex : s.enabled[0],false);
  }
  function visible(s) {
    if (!s.wrapper.isConnected || disabled(s) || !s.trigger.getClientRects().length || getComputedStyle(s.trigger).visibility !== 'visible') return false;
    const r = s.trigger.getBoundingClientRect();
    if (!r.width || !r.height || r.bottom <= 0 || r.top >= innerHeight || r.right <= 0 || r.left >= document.documentElement.clientWidth) return false;
    // Close when the anchor scrolls out of a clipping modal or page container.
    for (let p = s.wrapper.parentElement; p && p !== document.body; p = p.parentElement) {
      const c = getComputedStyle(p), b = p.getBoundingClientRect();
      if (/(auto|scroll|hidden|clip)/.test(c.overflowY) && (r.bottom <= b.top || r.top >= b.bottom)) return false;
      if (/(auto|scroll|hidden|clip)/.test(c.overflowX) && (r.right <= b.left || r.left >= b.right)) return false;
    }
    return true;
  }
  function position() {
    const s = current;
    if (!s) return;
    if (!visible(s)) {close();return;}
    const r = s.trigger.getBoundingClientRect(), vw = document.documentElement.clientWidth, vh = innerHeight;
    const edge=10,gap=5,above=Math.max(0,r.top-edge-gap),below=Math.max(0,vh-r.bottom-edge-gap);
    // Use natural text width, within sensible desktop limits; wrap longer labels.
    const canvas = position.canvas || (position.canvas = document.createElement('canvas'));
    const ctx = canvas.getContext('2d');
    ctx.font = getComputedStyle(s.menu).font;
    if (s.naturalWidth === null) {
      s.naturalWidth = 0;
      for (const node of s.items.values()) s.naturalWidth=Math.max(s.naturalWidth,ctx.measureText(node.textContent).width);
    }
    const natural = s.naturalWidth;
    const width=Math.min(vw-2*edge,Math.max(r.width,Math.min(560,Math.max(180,natural+54))));
    Object.assign(s.menu.style,{width:width+'px',left:Math.max(edge,Math.min(r.left,vw-edge-width))+'px',maxHeight:'none',top:'0px'});
    const desired=Math.min(340,s.menu.scrollHeight+2);
    const up=below<desired && above>below;
    const available=Math.floor(Math.min(340,up?above:below));
    if (available < 44) {close();return;}
    s.menu.style.maxHeight=available+'px';
    const height=s.menu.getBoundingClientRect().height;
    s.menu.style.top=(up?r.top-gap-height:r.bottom+gap)+'px';
  }
  function schedulePosition(){if(current&&!frame)frame=requestAnimationFrame(()=>{frame=0;position();});}
  function close(restoreFocus=false) {
    const s=current;if(!s)return;
    current=null;s.wrapper.classList.remove('open');s.trigger.setAttribute('aria-expanded','false');s.trigger.removeAttribute('aria-activedescendant');
    s.menu.remove();s.menu.replaceChildren();s.items.clear();s.enabled=[];
    if(restoreFocus&&s.trigger.isConnected&&!s.trigger.disabled)s.trigger.focus({preventScroll:true});
  }
  function open(s) {
    close();if(disabled(s))return;
    sync(s);current=s;s.active=s.select.selectedIndex;s.wrapper.classList.add('open');s.trigger.setAttribute('aria-expanded','true');
    build(s);document.body.append(s.menu);position();if(current===s)active(s,s.active);
  }
  function choose(s,index) {
    if(current!==s||disabled(s)||!s.enabled.includes(index))return;
    const changed=s.select.selectedIndex!==index;
    s.select.selectedIndex=index;close(true);sync(s);
    if(changed){s.select.dispatchEvent(new Event('input',{bubbles:true}));s.select.dispatchEvent(new Event('change',{bubbles:true}));}
  }
  function key(s,event) {
    if(event.key==='Tab'){close();return;}
    if(event.key==='Escape')return; // handled in capture, before modal Escape
    if(['ArrowDown','ArrowUp','Home','End','Enter',' '].includes(event.key)) {
      event.preventDefault();
      if(current!==s){open(s);return;}
      if(event.key==='Enter'||event.key===' '){choose(s,s.active);return;}
      const i=s.enabled.indexOf(s.active),n=s.enabled.length;
      if(n)active(s,s.enabled[event.key==='Home'?0:event.key==='End'?n-1:event.key==='ArrowDown'?Math.min(n-1,i+1):Math.max(0,i-1)]);
      return;
    }
    if(event.key.length===1&&!event.ctrlKey&&!event.altKey&&!event.metaKey){
      event.preventDefault();if(current!==s)open(s);if(current!==s)return;
      const now=Date.now();s.search=(now-(s.searchAt||0)<700?s.search||'':'')+event.key.toLocaleLowerCase('de');s.searchAt=now;
      const index=s.enabled.find(i=>labelFor(s.select.options[i]).toLocaleLowerCase('de').startsWith(s.search));if(index!==undefined)active(s,index);
    }
  }
  function enhance(select) {
    if(states.has(select)){queueSync(states.get(select));return;}
    if(select.multiple||select.size>1||select.matches('[data-fib-select-native-only], [aria-hidden="true"]')||!select.parentElement)return;
    const wrapper=document.createElement('div');wrapper.className='fib-ui-select';
    const style=getComputedStyle(select);if(style.flexGrow!=='0'||style.flexShrink!=='1'||style.flexBasis!=='auto')wrapper.style.flex=style.flex;
    select.before(wrapper);wrapper.append(select);select.classList.add('fib-ui-native-select');select.dataset.fibUiEnhanced='true';
    const trigger=document.createElement('button');trigger.type='button';trigger.className='fib-ui-select-trigger';trigger.setAttribute('role','combobox');trigger.setAttribute('aria-haspopup','listbox');trigger.setAttribute('aria-expanded','false');
    const menu=document.createElement('div');menu.className='fib-ui-select-menu is-portal';menu.id='fib-select-list-'+(++serial);menu.setAttribute('role','listbox');trigger.setAttribute('aria-controls',menu.id);
    const label=document.createElement('span');label.className='fib-ui-select-label';label.id=menu.id+'-label';
    const labelledBy=select.getAttribute('aria-labelledby');const associated=Array.from(select.labels||[]);
    if(labelledBy)trigger.setAttribute('aria-labelledby',labelledBy+' '+label.id);
    else if(select.getAttribute('aria-label'))trigger.setAttribute('aria-label',select.getAttribute('aria-label'));
    else if(associated.length){const ids=associated.map((l,i)=>{if(!l.id)l.id=menu.id+'-field-'+i;return l.id;});trigger.setAttribute('aria-labelledby',ids.join(' ')+' '+label.id);}
    trigger.tabIndex=select.tabIndex;select.tabIndex=-1;select.setAttribute('aria-hidden','true');
    trigger.innerHTML='<span class="fib-ui-select-chevron" aria-hidden="true"><svg viewBox="0 0 16 16" width="16" height="16" fill="none"><path d="m4 6 4 4 4-4" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/></svg></span>';
    trigger.prepend(label);wrapper.append(trigger);
    const s={select,wrapper,trigger,label,menu,items:new Map(),enabled:[]};states.set(select,s);
    // Keep programmatic .value/.selectedIndex changes in sync without polling.
    for(const prop of ['value','selectedIndex']){
      const d=Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype,prop);
      if(d?.get&&d?.set&&!Object.hasOwn(select,prop))Object.defineProperty(select,prop,{configurable:true,get(){return d.get.call(this);},set(value){d.set.call(this,value);queueSync(s);}});
    }
    trigger.addEventListener('click',()=>current===s?close():open(s));trigger.addEventListener('keydown',e=>key(s,e));
    menu.addEventListener('pointerdown',e=>{if(e.target.closest('[data-index]'))e.preventDefault();});
    menu.addEventListener('click',e=>{const node=e.target.closest('[data-index]');if(node)choose(s,Number(node.dataset.index));});
    menu.addEventListener('wheel',e=>e.stopPropagation(),{passive:true});
    select.addEventListener('change',()=>queueSync(s));select.addEventListener('input',()=>queueSync(s));
    select.addEventListener('focus',()=>trigger.focus({preventScroll:true}));
    select.addEventListener('invalid',()=>trigger.focus());
    new MutationObserver(()=>queueSync(s)).observe(select,{childList:true,subtree:true,attributes:true,characterData:true});
    sync(s);
  }
  function scan(root){if(root instanceof HTMLSelectElement)enhance(root);else root.querySelectorAll?.('select').forEach(enhance);}
  document.addEventListener('pointerdown',e=>{if(current&&!current.wrapper.contains(e.target)&&!current.menu.contains(e.target))close();},true);
  document.addEventListener('keydown',e=>{if(current&&e.key==='Escape'){e.preventDefault();e.stopImmediatePropagation();close(true);}},true);
  document.addEventListener('focusin',e=>{if(current&&!current.wrapper.contains(e.target)&&!current.menu.contains(e.target))close();});
  document.addEventListener('reset',e=>queueMicrotask(()=>scan(e.target)),true);
  window.addEventListener('resize',schedulePosition,{passive:true});window.addEventListener('scroll',e=>{if(e.target!==current?.menu)schedulePosition();},{capture:true,passive:true});
  ['fib-mdt:navigated','fib-mdt:session-invalid','fib-mdt:session-cleared','pagehide','blur'].forEach(event=>window.addEventListener(event,()=>close()));
  function init(){scan(document);new MutationObserver(records=>{if(current&&!visible(current))close();for(const r of records){if(r.type==='attributes'){if(r.target instanceof HTMLFieldSetElement)scan(r.target);continue;}for(const node of r.addedNodes)if(node.nodeType===1&&!node.closest('.fib-ui-select-menu'))scan(node);}}).observe(document.body,{subtree:true,childList:true,attributes:true,attributeFilter:['disabled','hidden','aria-hidden']});}
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init,{once:true});else init();
  window.FIB_MDT_SELECTS=Object.freeze({refresh:(root=document)=>scan(root),close:()=>close(),reposition:schedulePosition,isOpen:()=>!!current});
})();
