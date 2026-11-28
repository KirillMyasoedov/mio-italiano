import {test} from 'node:test';
import assert from 'node:assert/strict';
import {splitText,validateAnalysis,validateTexts,TEXT_CHUNK_SIZE} from '../text-core.js';
import worker from '../cloudflare/worker.js';
const example={italian:'Sono andato al negozio.',translation:'Я сходил в магазин.',corrections:[{before:'ho andato',after:'sono andato',explanation:'Andare образует passato prossimo с essere.'}],grammar:[{fragment:'sono andato',name:'Passato prossimo',explanation:'Essere + причастие; согласование с подлежащим.'}]};
const origin='https://kirillmyasoedov.github.io';
const request=(body,headers={})=>new Request('https://worker.test/api/text-analysis',{method:'POST',headers:{Origin:origin,Authorization:'Bearer '+'t'.repeat(72),'Content-Type':'application/json',...headers},body:JSON.stringify(body)});
test('long texts split losslessly at readable boundaries, including surrogate pairs',()=>{
 for(const source of ['Una storia.\n'.repeat(700),'Привет! '.repeat(1000),'🎵'.repeat(3000),'x'.repeat(9000)]){
  const chunks=splitText(source);assert.equal(chunks.join(''),source);assert.ok(chunks.every(c=>c.length<=TEXT_CHUNK_SIZE));
  assert.ok(chunks.every(c=>!/[\uD800-\uDBFF]$/.test(c)));
 }
 assert.deepEqual(splitText(''),[]);
 assert.deepEqual(splitText('Ciao!'),['Ciao!']);
});
test('saved text validation preserves partial analysis and rejects malformed backups',()=>{
 const source='Una storia. '.repeat(700),chunks=splitText(source);
 const doc={id:'test',title:'История',source,direction:'it-ru',analyzedSource:source,analyzedDirection:'it-ru',updated:Date.now(),parts:[{source:chunks[0],result:example}]};
 assert.equal(validateTexts([doc])[0].source,source);
 assert.throws(()=>validateTexts([doc,doc]));assert.throws(()=>validateTexts([{...doc,parts:[{source:'wrong',result:example}]}]));
 assert.throws(()=>validateTexts([{...doc,analyzedDirection:'bad'}]));
 assert.throws(()=>validateAnalysis({...example,grammar:[{name:'x'}]}));
});
test('AI route enforces origin, token, method and chunk bounds before inference',async()=>{
 let calls=0;const env={ALLOWED_ORIGIN:origin,AI:{run(){calls++;return {response:JSON.stringify(example)}}}};
 assert.equal((await worker.fetch(request({text:'Ciao',direction:'it-ru'},{Origin:'https://other.test'}),env)).status,403);
 assert.equal((await worker.fetch(request({text:'Ciao',direction:'it-ru'},{Authorization:''}),env)).status,401);
 for(const body of [{text:'x'.repeat(1801),direction:'it-ru'},{text:'',direction:'it-ru'},{text:'Ciao',direction:'x'}])assert.equal((await worker.fetch(request(body),env)).status,400);
 assert.equal(calls,0);
 const get=new Request('https://worker.test/api/text-analysis',{headers:{Origin:origin,Authorization:'Bearer '+'t'.repeat(72)}});
 assert.equal((await worker.fetch(get,env)).status,405);
});
test('AI route returns validated analysis, with instructions for each translation direction',async()=>{
 for(const direction of ['ru-it','it-ru']){
  let inputs;
  const env={ALLOWED_ORIGIN:origin,AI:{async run(model,input){inputs=input;assert.match(model,/mistral-small/);return {response:JSON.stringify(example)}}}};
  const response=await worker.fetch(request({text:'Io ho andato al negozio.',direction}),env);
  assert.equal(response.status,200);assert.equal(response.headers.get('Access-Control-Allow-Origin'),origin);
  assert.deepEqual((await response.json()).result,example);assert.equal(inputs.guided_json.type,'object');
  assert.match(inputs.messages[0].content,direction==='ru-it'?/русский → итальянский/:/итальянский → русский/);
 }
});
test('quota failures and malformed/truncated AI results preserve actionable error states',async()=>{
 for(const [error,status] of [[new Error('daily neuron limit exceeded'),429],[new Error('network unavailable'),502]]){
  const res=await worker.fetch(request({text:'Ciao',direction:'it-ru'}),{ALLOWED_ORIGIN:origin,AI:{run(){throw error}}});assert.equal(res.status,status);assert.match((await res.json()).error,/сохранены/);
 }
 const res=await worker.fetch(request({text:'Ciao',direction:'it-ru'}),{ALLOWED_ORIGIN:origin,AI:{run:async()=>({response:'{"italian":'})}});assert.equal(res.status,502);
 assert.equal((await worker.fetch(request({text:'Ciao',direction:'it-ru'}),{ALLOWED_ORIGIN:origin})).status,503);
});
