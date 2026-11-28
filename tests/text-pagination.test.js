import {test} from 'node:test';
import assert from 'node:assert/strict';
import {paginateText,assignRules,paginateRules,buildReadingPages} from '../text-pagination.js';
test('display text pages fit the available space without losing words, newlines or emoji',()=>{
 for(const text of ['Una frase.\n'.repeat(70),'👋'.repeat(100),'a'.repeat(200),'Una frase molto lunga senza punteggiatura '.repeat(20)]){
  const pages=paginateText(text,s=>Array.from(s).length<=70);
  assert.equal(pages.join(''),text);assert.ok(pages.every(p=>Array.from(p).length<=70));
  assert.ok(pages.every(p=>!/[\uD800-\uDBFF]$/.test(p)));
 }
});
test('grammar and corrections follow the Italian passage they refer to; general rules are retained',()=>{
 const result={corrections:[{before:'ho andato',after:'sono andato',explanation:'Essere.'}],grammar:[{name:'Articolo',fragment:'del pane',explanation:'Partitivo.'},{name:'Generale',fragment:'non presente',explanation:'Da conservare.'}]};
 const groups=assignRules(['Ieri sono andato al negozio. ','Ho comprato del pane.'],result);
 assert.equal(groups[0][0].title,'Исправление');assert.equal(groups[1][0].title,'Articolo');
 assert.equal(groups[0][1].general,true);assert.equal(groups.flat().length,3);
});
test('long explanations and citations continue across pages without dropping content',()=>{
 const rule={title:'Regola',fragment:'Citazione '.repeat(30),explanation:'Spiegazione '.repeat(70)};
 const fits=rules=>rules.reduce((n,r)=>n+r.title.length+r.fragment.length+r.explanation.length,0)<=100;
 const pages=paginateRules([rule],fits);assert.ok(pages.every(fits));
 assert.equal(pages.flat().map(r=>r.fragment).join(''),rule.fragment);
 assert.equal(pages.flat().map(r=>r.explanation).join(''),rule.explanation);
});
test('reading pages separate AI chunks from presentation and retain synchronized grammar',()=>{
 const italian='Primo periodo. Secondo periodo. Terzo periodo.';
 const record={analyzedDirection:'ru-it',parts:[{result:{italian,translation:italian,corrections:[],grammar:[{name:'Regola',fragment:'Secondo',explanation:'Una spiegazione. '.repeat(30)}]}}]};
 const pages=buildReadingPages(record,s=>s.length<=18,(s,rules)=>rules.reduce((n,r)=>n+r.fragment.length+r.explanation.length,0)<=90);
 assert.ok(pages.length>3);assert.ok(pages.filter(p=>p.rules.length).every(p=>p.text.includes('Secondo')));
 assert.equal(pages.flatMap(p=>p.rules).map(r=>r.explanation).join(''),record.parts[0].result.grammar[0].explanation);
});
test('Italian-to-Russian pages preserve the whole translation and keep rules on Italian passages',()=>{
 const result={italian:'Sono andato al negozio. Ho comprato del pane.',translation:'Я пошёл в магазин. Я купил немного хлеба.',corrections:[{before:'ho andato',after:'Sono andato',explanation:'Essere.'}],grammar:[{name:'Partitivo',fragment:'del pane',explanation:'Un po’ di pane.'}]};
 const pages=buildReadingPages({analyzedDirection:'it-ru',parts:[{result}]},s=>s.length<=25,()=>true);
 assert.equal(pages.filter(p=>p.translationOnly).map(p=>p.text).join(''),result.translation);
 assert.equal(pages.filter(p=>!p.translationOnly).map(p=>p.text).join(''),result.italian);
 assert.ok(pages.filter(p=>p.rules.length).every(p=>!p.translationOnly));
 assert.equal(pages.flatMap(p=>p.rules).length,2);
});
