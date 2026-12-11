// Bounded lexical search, no embeddings, paid API, extra database reads or index.
const STOP=new Set('der die das den dem des ein eine einer einen einem eines und oder aber auch ist sind war wie was wer wann wo welche welcher welches welchen welchem welche kann muss soll darf ich du wir sie es mir mich im in am an auf zu zum zur von für mit bei nach aus über unter um als nicht nur noch denn sich man wird werden wurde gilt gelten bitte'.split(' '));
const words=s=>String(s).toLowerCase().match(/[\p{L}\p{N}]+/gu)||[];
const stem=w=>w.length>5?w.replace(/(?:ungen|en|er|es|e|n|s)$/,''):w;
function countNewlines(s){let n=0,p=-1;while((p=s.indexOf('\n',p+1))>=0)n++;return n;}
export function retrievePassages(sources,question,budget=18000){
 // Limit distinct search terms to avoid pathological CPU use on the free worker.
 const terms=[...new Set(words(question).filter(w=>w.length>1&&!STOP.has(w)).map(stem))].slice(0,32);
 const out=[];let excerpted=false;
 const perSource=Math.floor(budget/Math.max(1,sources.length));
 for(const source of sources){
  const content=String(source.content);if(content.length<=perSource){out.push({...source,content,passages:[{from:1,to:countNewlines(content)+1}],excerpted:false});continue;}
  excerpted=true;const chunks=[];let pos=0,line=1;
  // Prefer existing line boundaries; a very long individual line is split as needed.
  while(pos<content.length){let end=Math.min(content.length,pos+2100);if(end<content.length){const boundary=content.lastIndexOf('\n',end-1)+1;if(boundary>pos+700)end=boundary;}
   const value=content.slice(pos,end),hay=value.toLowerCase(),newlines=countNewlines(value);let score=0;
   for(const term of terms){let p=hay.indexOf(term);if(p<0)continue;score+=5;for(let i=0;i<3;i++){p=hay.indexOf(term,p+term.length);if(p<0)break;score++;}}
   chunks.push({text:value,from:line,to:line+newlines-(value.endsWith('\n')?1:0),score,i:chunks.length});line+=newlines;pos=end;
  }
  const matching=chunks.filter(c=>c.score>0).sort((a,b)=>b.score-a.score||a.i-b.i);const chosen=[];const usedIndices=new Set();let used=0;
  function add(c){if(!c||usedIndices.has(c.i))return;const label=`[Zeilen ${c.from}–${c.to}]\n`;const len=label.length+c.text.length+2;if(used+len>perSource)return;chosen.push(c);usedIndices.add(c.i);used+=len;}
  // Strongest matches first, then adjacent text for definitions/exceptions spanning a boundary.
  for(const c of matching)add(c);
  for(const c of matching.slice(0,4)){add(chunks[c.i-1]);add(chunks[c.i+1]);}
  // For a broad question with no exact hits, select dispersed excerpts, not a purported full summary.
  const slots=Math.max(1,Math.floor(perSource/2200));for(let i=0;i<slots;i++)add(chunks[Math.floor(i*(chunks.length-1)/Math.max(1,slots-1))]);
  for(const c of chunks){if(used>=perSource-100)break;add(c);}
  chosen.sort((a,b)=>a.i-b.i);out.push({...source,content:chosen.map(c=>`[Zeilen ${c.from}–${c.to}]\n${c.text}`).join('\n\n'),passages:chosen.map(({from,to})=>({from,to})),excerpted:true});
 }
 return {sources:out,excerpted};
}
