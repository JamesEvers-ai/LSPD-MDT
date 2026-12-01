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
function parts(p){const names=[],branches=[];for(const value of [p?.department,p?.unit]){const raw=clean(value),m=raw.match(/^(Central Division|Northern Division)\s*[–—-]\s*(.+)$/i);const n=canonical(m?m[2]:raw);if(n)names.push(n);if(m)branches.push(canonical(m[1]));const fixed=fixedBranch(n);if(fixed)branches.push(fixed);}return {names:[...new Set(names)],branches:[...new Set(branches)]};}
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
export function primaryFor(p){
 const info=assignmentInfo(p?.primary_division??p?.divisionAssignment??p?.primaryDivision),{branches,names}=parts(p);
 if(!info||!assignmentMatches(info,names))return '';
 const values=[...new Set([info.branch,...branches].filter(Boolean))];
 if(values.length!==1||(values[0]===IA&&names.some(n=>shared.includes(n))))return '';
 return values[0];
}
export function divisionAssignmentFor(p){
 const explicit=clean(p?.primary_division??p?.divisionAssignment??p?.primaryDivision);
 return explicit||primaryFor(p);
}
export function validatePrimary(p){
 const explicit=clean(p.primary_division),info=assignmentInfo(explicit),{branches,names}=parts(p),branch=primaryFor(p);
 if(!info||(explicit&&!branch)||branches.length>1||(branches.includes(IA)&&names.some(n=>shared.includes(n))))throw Object.assign(new Error('Die übergeordnete Division passt nicht zur Abteilung oder Einheit. Bitte die richtige Central-/Northern-Zuordnung auswählen.'),{status:400});
 return explicit||branch;
}
export function directScopes(p){const {names,branches}=parts(p),branch=primaryFor(p);if(branches.length>1||(clean(p?.primary_division??p?.divisionAssignment??p?.primaryDivision)&&!branch)||(branch===IA&&names.some(n=>shared.includes(n))))return [];return [...new Set(names.map(n=>qualified(n,branch)).filter(Boolean))];}
export function descendants(scope){const m=scope.match(/^(Central Division|Northern Division) – (.+)$/);const n=m?m[2]:scope,b=m?m[1]:fixedBranch(scope);const out=[];for(const child of children[n]||[]){const q=qualified(child,b);if(q)out.push(q,...descendants(q));}return [...new Set(out)];}
export function leadershipScopes(p,rank){const direct=directScopes(p),r=normalized(rank).replace(/\./g,'');const out=new Set(direct);for(const org of direct){const n=org.split(' – ').at(-1);const secondary=['Patrol Division','Investigative Division','Metropolitan Division','Support Division'].includes(n);const commander=(org===C&&r==='commander of cd')||(org===N&&r==='commander of nd')||(org===IA&&r==='commander of iad');if((r==='captain ii'&&secondary)||commander)for(const child of descendants(org))out.add(child);}
 // Commanders must have a matching primary assignment; no cross-division expansion.
 return [...out];}
export function memberOf(p,org){const direct=directScopes(p);if(shared.includes(org))return !primaryFor(p)&&parts(p).names.includes(org);return direct.some(x=>x===org||descendants(org).includes(x));}
