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
    const start=full.indexOf(rule.anchor),index=start<0?0:ranges.findIndex(([from,to])=>start>=from&&start<to);
    groups[Math.max(0,index)].push({...rule,general:start<0});
  }
  return groups;
}
export function paginateRules(rules,fits){
  const pages=[];let page=[];
  for(const rule of rules){
    if(fits([...page,rule])){page.push(rule);continue}
    if(page.length){pages.push(page);page=[]}
    if(fits([rule])){page.push(rule);continue}
    if(fits([{...rule,explanation:''}])){
      // Start the explanation on the same page as its citation whenever it fits.
      const first=fittingPrefix(rule.explanation,text=>fits([{...rule,explanation:text}]));
      pages.push([{...rule,explanation:first}]);
      const remainder=rule.explanation.slice(first.length);
      const base={...rule,fragment:'',explanation:'',continued:true};
      const continuations=paginateText(remainder,text=>fits([{...base,explanation:text}]));
      continuations.forEach((text,index)=>{const entry={...base,explanation:text};if(index===continuations.length-1)page=[entry];else pages.push([entry])});
      continue;
    }
    // Very long citations or explanations also continue on the next page.
    const longTitle=!fits([{...rule,fragment:'',explanation:'',continued:true}]);
    const base={...rule,title:longTitle?'Разбор':rule.title,fragment:'',explanation:'',continued:true};
    let continuation=false;
    for(const field of longTitle?['title','fragment','explanation']:['fragment','explanation']){
      for(const value of paginateText(rule[field],text=>fits([{...base,[field]:text}]))){
        const part={...base,[field]:value,continued:continuation};continuation=true;
        if(page.length&&!fits([...page,part])){pages.push(page);page=[]}
        page.push(part);
      }
    }
  }
  if(page.length)pages.push(page);return pages.length?pages:[[]];
}
export function buildReadingPages(record,fitsText,fitsRules){
  const pages=[];
  record.parts.forEach(({result},partIndex)=>{
    // The Russian translation is kept intact as reading pages; grammar quotes refer
    // to the following Italian pages, avoiding guessed sentence alignment.
    if(record.analyzedDirection==='it-ru')for(const text of paginateText(result.translation,t=>fitsText(t,true)))pages.push({text,italian:'',rules:[],translationOnly:true,partIndex});
    const pieces=paginateText(result.italian,t=>fitsText(t,false)),groups=assignRules(pieces,result);
    pieces.forEach((text,index)=>{
      const rulePages=paginateRules(groups[index],rules=>fitsRules(text,rules));
      rulePages.forEach((rules,continuation)=>pages.push({text,italian:text,rules,partIndex,continuation:continuation>0,translationOnly:false}));
    });
  });
  return pages;
}
