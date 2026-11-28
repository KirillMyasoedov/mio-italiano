// Shared by the Worker and the offline text library.
export const TEXT_CHUNK_SIZE=1800;
export function splitText(text,limit=TEXT_CHUNK_SIZE){
  const chunks=[];let rest=String(text);
  while(rest.length>limit){
    const prefix=rest.slice(0,limit+1);let end=-1;
    // Prefer paragraphs/lines, then sentence endings, then whitespace.
    for(const pattern of [/\n+/g,/[.!?…][»”"')]*\s+/g,/\s+/g]){
      const matches=[...prefix.matchAll(pattern)].filter(m=>m.index+m[0].length<=limit&&m.index>=limit/3);
      if(matches.length){const match=matches.at(-1);end=match.index+match[0].length;break}
    }
    if(end<0){end=limit;if(/[\uD800-\uDBFF]/.test(rest[end-1]))end--}
    chunks.push(rest.slice(0,end));rest=rest.slice(end);
  }
  if(rest)chunks.push(rest);return chunks;
}
export function validateAnalysis(value){
  const str=(v,max=20000)=>typeof v==='string'&&v.length<=max;
  if(!value||!str(value.translation)||!value.translation.trim()||!str(value.italian)||!value.italian.trim()||
    !Array.isArray(value.corrections)||value.corrections.length>100||!value.corrections.every(c=>c&&str(c.before,3000)&&str(c.after,3000)&&str(c.explanation,5000))||
    !Array.isArray(value.grammar)||!value.grammar.length||value.grammar.length>100||!value.grammar.every(g=>g&&str(g.fragment,3000)&&str(g.name,300)&&str(g.explanation,5000)))throw Error('Некорректный разбор. Попробуйте обработать эту часть ещё раз.');
  return {translation:value.translation,italian:value.italian,corrections:value.corrections.map(c=>({before:c.before,after:c.after,explanation:c.explanation})),grammar:value.grammar.map(g=>({fragment:g.fragment,name:g.name,explanation:g.explanation}))};
}
export function validateTexts(records){
  if(!Array.isArray(records)||records.length>10000)throw Error('Неверный список текстов');
  const ids=new Set();
  return records.map(r=>{
    if(!r||typeof r.id!=='string'||!r.id||r.id.length>100||ids.has(r.id)||typeof r.title!=='string'||r.title.length>200||typeof r.source!=='string'||!['ru-it','it-ru'].includes(r.direction)||typeof r.analyzedSource!=='string'||(r.analyzedDirection!==undefined&&!['ru-it','it-ru'].includes(r.analyzedDirection))||!Array.isArray(r.parts)||!Number.isFinite(r.updated))throw Error('Неверный сохранённый текст');
    ids.add(r.id);
    const chunks=splitText(r.analyzedSource);
    if(r.parts.length>chunks.length)throw Error('Неверные части текста');
    return {id:r.id,title:r.title,source:r.source,direction:r.direction,analyzedDirection:r.analyzedDirection===undefined?r.direction:r.analyzedDirection,analyzedSource:r.analyzedSource,updated:r.updated,parts:r.parts.map((p,i)=>{if(p.source!==chunks[i])throw Error('Части текста не совпадают');return {source:p.source,result:validateAnalysis(p.result)}})};
  });
}
