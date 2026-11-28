// Display pages are independent of the chunks sent to AI. All saved text is retained.
function fittingPrefix(text,fits){
  if(!text)return '';
  if(fits(text))return text;
  const characters=Array.from(text);let low=1,high=characters.length,best=0;
  while(low<=high){const mid=Math.floor((low+high)/2);if(fits(characters.slice(0,mid).join(''))){best=mid;low=mid+1}else high=mid-1}
  if(!best)return '';
  let end=characters.slice(0,best).join('').length;
  const prefix=text.slice(0,end);
  for(const expression of [/[.!?…][»”"')]*\s+|\n+/g,/\s+/g]){
    const matches=[...prefix.matchAll(expression)].filter(m=>m.index+m[0].length>=end/2);
    if(matches.length){const m=matches.at(-1);end=m.index+m[0].length;break}
  }
  return text.slice(0,end);
}
export function paginateText(text,fits){
  const pages=[];let rest=text;
  while(rest){const part=fittingPrefix(rest,fits)||Array.from(rest)[0];pages.push(part);rest=rest.slice(part.length)}
  return pages;
}
export function assignRules(pieces,result){
  const full=pieces.join(''),groups=pieces.map(()=>[]),ranges=[];let offset=0;
  for(const piece of pieces){ranges.push([offset,offset+piece.length]);offset+=piece.length}
  const rules=[...result.corrections.map(c=>({title:'Исправление',fragment:c.before+' → '+c.after,explanation:c.explanation,anchor:c.after})),...result.grammar.map(g=>({title:g.name,fragment:g.fragment,explanation:g.explanation,anchor:g.fragment}))];
  for(const rule of rules){
    const matches=new Set();let start=rule.anchor?full.indexOf(rule.anchor):-1;
    while(start>=0){
      const end=start+rule.anchor.length;
      ranges.forEach(([from,to],index)=>{if(start<to&&end>from)matches.add(index)});
      start=full.indexOf(rule.anchor,start+Math.max(1,rule.anchor.length));
    }
    if(!matches.size)groups[0]?.push({...rule,general:true});
    else for(const index of matches)groups[index].push({...rule,general:false});
  }

  return groups;
}
export function buildReadingPages(record,fitsText){
  const pages=[];
  record.parts.forEach(({result},partIndex)=>{
    // The Russian translation is kept intact as reading pages; grammar quotes refer
    // to the following Italian pages, avoiding guessed sentence alignment.
    if(record.analyzedDirection==='it-ru')for(const text of paginateText(result.translation,t=>fitsText(t,true)))pages.push({text,italian:'',rules:[],translationOnly:true,partIndex});
    const pieces=paginateText(result.italian,t=>fitsText(t,false)),groups=assignRules(pieces,result);
    pieces.forEach((text,index)=>pages.push({text,italian:text,rules:groups[index],partIndex,translationOnly:false}));
  });
  return pages;
}
