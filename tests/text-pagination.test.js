import {test} from 'node:test';
import assert from 'node:assert/strict';
import {paginateText,assignRules,buildReadingPages} from '../text-pagination.js';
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
test('all grammar for a passage stays on its translation page regardless of explanation length',()=>{
 const italian='Primo periodo. Secondo periodo. Terzo periodo.';
 const grammar=Array.from({length:29},(_,i)=>({name:'Regola '+i,fragment:'Secondo',explanation:'Una spiegazione molto lunga. '.repeat(100)}));
 const record={analyzedDirection:'ru-it',parts:[{result:{italian,translation:italian,corrections:[],grammar}}]};
 const pages=buildReadingPages(record,s=>s.length<=18);
 assert.equal(pages.map(p=>p.text).join(''),italian);
 assert.equal(new Set(pages.map(p=>p.text)).size,pages.length);
 const second=pages.find(p=>p.text.includes('Secondo'));assert.equal(second.rules.length,29);
 assert.equal(second.rules[0].explanation,grammar[0].explanation);
 assert.equal(pages.flatMap(p=>p.rules).length,29);
 const short=structuredClone(record);short.parts[0].result.grammar[0].explanation='Breve.';
 assert.equal(buildReadingPages(short,s=>s.length<=18).length,pages.length);
});
test('Italian-to-Russian pages preserve the whole translation and keep rules on Italian passages',()=>{
 const result={italian:'Sono andato al negozio. Ho comprato del pane.',translation:'Я пошёл в магазин. Я купил немного хлеба.',corrections:[{before:'ho andato',after:'Sono andato',explanation:'Essere.'}],grammar:[{name:'Partitivo',fragment:'del pane',explanation:'Un po’ di pane.'}]};
 const pages=buildReadingPages({analyzedDirection:'it-ru',parts:[{result}]},s=>s.length<=25,()=>true);
 assert.equal(pages.filter(p=>p.translationOnly).map(p=>p.text).join(''),result.translation);
 assert.equal(pages.filter(p=>!p.translationOnly).map(p=>p.text).join(''),result.italian);
 assert.ok(pages.filter(p=>p.rules.length).every(p=>!p.translationOnly));
 assert.equal(pages.flatMap(p=>p.rules).length,2);
});
test('rules spanning a page boundary or repeated passages remain visible on every matching page',()=>{
 const groups=assignRules(['Sono andato al ','negozio. Sono andato.'],{corrections:[],grammar:[{name:'Essere',fragment:'Sono andato',explanation:'Una regola.'},{name:'Destinazione',fragment:'al negozio',explanation:'Un’altra regola.'}]});
 assert.deepEqual(groups.map(rules=>rules.map(rule=>rule.title)),[['Essere','Destinazione'],['Essere','Destinazione']]);
});
