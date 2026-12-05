// Organizational scope for workspaces and application routing. This does not
// grant module permissions or change personal equipment authorizations.
export const baseOrganizations=Object.freeze(['Internal Affairs Division','Central Division','Northern Division','Patrol Division','Investigative Division','Metropolitan Division','Support Division','Internal Affairs','Patrol Unit','Detective Bureau','Special Weapons and Tactics','Gang Enforcement Detail','Canine (K9)','Police Academy','Public Relations Office','Air Support Division','High Command']);
const C='Central Division',N='Northern Division',IA='Internal Affairs Division';
const shared=['Patrol Division','Patrol Unit','Investigative Division','Detective Bureau'];
const children={
 'Patrol Division':['Patrol Unit'], 'Investigative Division':['Detective Bureau'],
 'Metropolitan Division':['Special Weapons and Tactics','Gang Enforcement Detail','Canine (K9)'],
 'Support Division':['Police Academy','Air Support Division','Public Relations Office'],
 [IA]:['Internal Affairs'], [C]:['Patrol Division','Investigative Division','Metropolitan Division'], [N]:['Patrol Division','Investigative Division','Support Division']
};
const clean=v=>String(v??'').trim();
const normalized=v=>clean(v).toLowerCase().replace(/\s+/g,' ');
const aliases={'air support unit':'Air Support Division','k9 unit':'Canine (K9)','s.w.a.t.':'Special Weapons and Tactics','swat':'Special Weapons and Tactics','ged':'Gang Enforcement Detail'};
const canonical=v=>baseOrganizations.find(x=>normalized(x)===normalized(v))||aliases[normalized(v)]||'';
export const organizations=Object.freeze([...baseOrganizations,...[C,N].flatMap(b=>shared.map(n=>`${b} – ${n}`))]);
export const selectableOrganizations=Object.freeze(organizations.filter(x=>!shared.includes(x)));
export const qualified=(n,b)=>shared.includes(n)?([C,N].includes(b)?`${b} – ${n}`:''):n;
function fixedBranch(n){if(n===C||n==='Metropolitan Division'||children['Metropolitan Division'].includes(n))return C;if(n===N||n==='Support Division'||children['Support Division'].includes(n))return N;if(n===IA||n==='Internal Affairs')return IA;return '';}
function organizationPart(value){
 const raw=clean(value),m=raw.match(/^(Central Division|Northern Division)\s*[–—-]\s*(.+)$/i);
 const name=canonical(m?m[2]:raw);
 return {raw,name,branch:fixedBranch(name)||(m?canonical(m[1]):'')};
}
// A selected parent division is separate from the root branch used for access checks.
// Qualified secondary names identify the branch without a second stored column.
export const divisionAssignments=Object.freeze([C,N,IA,`${C} – Patrol Division`,`${N} – Patrol Division`,`${C} – Investigative Division`,`${N} – Investigative Division`,'Metropolitan Division','Support Division']);
function assignmentInfo(value){
 const explicit=clean(value);if(!explicit)return {value:'',branch:'',parent:''};
 if(!divisionAssignments.includes(explicit))return null;
 const match=explicit.match(/^(Central Division|Northern Division) – (.+)$/);
 if(match)return {value:explicit,branch:match[1],parent:match[2]};
 return {value:explicit,branch:fixedBranch(explicit),parent:[C,N,IA].includes(explicit)?'':explicit};
}
function assignmentMatches(info,names){
 if(!info?.parent)return true;
 const permitted=[info.parent,...(children[info.parent]||[])];
 return names.length>0&&names.every(n=>permitted.includes(n));
}
// The additional division is a freely editable personnel field, not a second
// authorization grant. An explicit primary affiliation takes precedence.
function context(p){
 const department=organizationPart(p?.department);
 let unit=organizationPart(p?.unit);
 if((department.branch&&unit.branch&&department.branch!==unit.branch)||
    (department.branch===IA&&shared.includes(unit.name))||
    (unit.branch===IA&&shared.includes(department.name)))unit=organizationPart('');
 const names=[...new Set([department.name,unit.name].filter(Boolean))];
 const info=assignmentInfo(p?.primary_division??p?.divisionAssignment??p?.primaryDivision);
 const knownBranch=department.branch||unit.branch;
 const compatible=!!info&&assignmentMatches(info,names)&&(!knownBranch||!info.branch||knownBranch===info.branch);
 let branch=knownBranch||(compatible?info.branch:'');
 if(branch===IA&&names.some(n=>shared.includes(n)))branch='';
 return {department,unit,names,branch,assignment:compatible?info.value:''};
}
export function primaryFor(p){return context(p).branch;}
export function divisionAssignmentFor(p){return clean(p?.primary_division??p?.divisionAssignment??p?.primaryDivision);}
export function validatePrimary(p){
 const explicit=clean(p.primary_division);
 if(!assignmentInfo(explicit))throw Object.assign(new Error('Unbekannte zusätzliche Division.'),{status:400});
 return explicit;
}
// Catalogs consume the same effective affiliation as workspaces, preventing a
// conflicting additional selection or unit from leaking another branch's rules.
export function effectivePersonnel(p){
 const c=context(p);
 return {...p,department:c.department.raw,unit:c.unit.raw,primary_division:c.assignment||c.branch||''};
}
export function directScopes(p){const {names,branch}=context(p);return [...new Set(names.map(n=>qualified(n,branch)).filter(Boolean))];}
export function descendants(scope){const m=scope.match(/^(Central Division|Northern Division) – (.+)$/);const n=m?m[2]:scope,b=m?m[1]:fixedBranch(scope);const out=[];for(const child of children[n]||[]){const q=qualified(child,b);if(q)out.push(q,...descendants(q));}return [...new Set(out)];}
export function leadershipScopes(p,rank){
 const direct=directScopes(p),r=normalized(rank).replace(/[^a-z0-9]/g,'');
 const out=new Set(direct);
 const commandRoots={commanderofcd:C,commanderofcentraldivision:C,commandercd:C,commanderofnd:N,commanderofnortherndivision:N,commandernd:N,commanderofiad:IA,commanderofinternalaffairsdivision:IA,commanderiad:IA};
 // A named Commander must belong to the branch of that command. A generic
 // Commander title is only interpreted with an explicit primary department.
 const root=commandRoots[r]||(r==='commander'&&[C,N,IA].includes(canonical(p?.department))?canonical(p.department):'');
 if(root&&primaryFor(p)===root&&direct.some(org=>org===root||descendants(root).includes(org))){
  return [...new Set([root,...descendants(root),...direct])];
 }
 for(const org of direct){
  const n=org.split(' – ').at(-1);
  if(r==='captainii'&&['Patrol Division','Investigative Division','Metropolitan Division','Support Division'].includes(n))for(const child of descendants(org))out.add(child);
 }
 return [...out];
}
export function memberOf(p,org){const direct=directScopes(p);if(shared.includes(org))return !primaryFor(p)&&context(p).names.includes(org);return direct.some(x=>x===org||descendants(org).includes(x));}
