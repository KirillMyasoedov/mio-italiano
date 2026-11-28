import {test} from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
import {pendingDue,validSubscription} from '../reminder-schedule.js';
function app(options={}){
 const elements=new Map(),events=new Map(),timers=[],timeouts=new Map();
 let timeoutId=0;
 let now=1800000000000,backup=null;
 const stored=new Map(Object.entries(options.storage||{}));
 const element=id=>{if(!elements.has(id)){
   const classes=new Set();
   elements.set(id,{value:'',setAttribute(name,value){this[name]=value},removeAttribute(name){delete this[name]},scrollIntoView(){},contains(){return false},classList:{add(name){classes.add(name)},remove(name){classes.delete(name)},toggle(name,hidden){hidden?classes.add(name):classes.delete(name)},contains:name=>classes.has(name)},children:[],focus(){},select(){},click(){this.onclick?.()},replaceChildren(...children){this.children=[...children]},append(...children){this.children.push(...children)},reset(){for(const name of ['newIt','newRu','newTranscription','newCat','newFolder'])element(name).value=''},style:{}});
 }return elements.get(id)};
 const tabs=['library','texts','manage'].map(id=>({...element('tab-'+id),dataset:{tab:id},click(){this.onclick()}}));
 const listen=(name,handler)=>{const handlers=events.get(name)||[];handlers.push(handler);events.set(name,handlers)};
 const document={visibilityState:'visible',getElementById:element,querySelectorAll:()=>tabs,querySelector:selector=>tabs.find(tab=>selector.includes(tab.dataset.tab)),createElement:()=>element(Symbol()),addEventListener:listen};
 const context=vm.createContext({document,Date:class extends Date{static now(){return now}},localStorage:{getItem:key=>stored.get(key)??null,setItem:(key,value)=>stored.set(key,value)},crypto:{randomUUID:()=>String(Math.random())},window:{addEventListener:listen},navigator:{serviceWorker:{addEventListener:listen}},location:{hash:'',protocol:'https:'},setInterval:callback=>timers.push(callback),setTimeout(callback,delay){const id=++timeoutId;timeouts.set(id,{callback,delay});return id},clearTimeout(id){timeouts.delete(id)},syncReminders(){},confirm:()=>true,Blob,URL:{createObjectURL:blob=>{backup=blob;return 'blob:test'},revokeObjectURL(){}},console});
 if(options.history){
  const entries=[options.historyState||null];let index=0;
  context.history={get state(){return entries[index]},replaceState(state){entries[index]=JSON.parse(JSON.stringify(state))},pushState(state){entries.splice(++index);entries.push(JSON.parse(JSON.stringify(state)))},go(delta){const next=index+delta;if(next>=0&&next<entries.length){index=next;for(const fn of events.get('popstate')||[])fn({state:entries[index]})}},back(){this.go(-1)},forward(){this.go(1)},get length(){return entries.length}};
 }
 if(options.speech){context.speechSynthesis=options.speech;context.window.speechSynthesis=options.speech;context.SpeechSynthesisUtterance=class{constructor(text){this.text=text}}}
 vm.runInContext(readFileSync(new URL('../app.js',import.meta.url),'utf8'),context);
 const run=code=>vm.runInContext(code,context);
 run.elements=elements;run.advance=ms=>{now+=ms};run.events=events;run.timers=timers;run.stored=stored;run.backup=()=>backup;run.fireTimeouts=delay=>{for(const [id,task] of [...timeouts])if(task.delay===delay){timeouts.delete(id);task.callback()}};
 return run;
}
test('practice repeats difficult phrases until easy, without mutating schedule',()=>{
 const run=app();
 run("phrases=phrases.slice(0,2);practiceOnly=true;resetReview();globalThis.original=JSON.stringify(phrases)");
 assert.equal(run('practicePool.size'),2);
 run('grade(0)');assert.equal(run('practicePool.size'),2);
 assert.equal(run('[...practicePool.values()].includes(8)'),true);
 run('grade(1)');assert.equal(run('[...practicePool.values()].includes(4)'),true);
 run('grade(2)');assert.equal(run('practicePool.size'),2);
 run('grade(3);grade(3)');assert.equal(run('practicePool.size'),0);
 assert.equal(run('current()'),undefined);
 assert.equal(run('JSON.stringify(phrases)===original'),true);
});
test('practice avoids immediate repeats and skips stable easy phrases',()=>{
 const run=app();run('phrases[0].easyStreak=3;practiceOnly=true;resetReview();globalThis.previous=current().id;grade(1)');
 assert.equal(run('current().id!==previous'),true);
 assert.equal(run('practicePool.has(phrases[0].id)'),false);
});
test('scheduled grades retain minute, ten minute, and day intervals',()=>{
 const run=app();
 for(const [grade,delay] of [[0,60000],[1,600000],[2,86400000],[3,259200000]]){
   assert.equal(run(`(()=>{let p=normalize({});let now=Date.now();schedule(p,${grade});return Math.abs(p.due-now-${delay})<100})()`),true);
 }
 run('let p=normalize({});schedule(p,3);schedule(p,3);schedule(p,3)');assert.equal(run('p.easyStreak'),3);
 run('schedule(p,1)');assert.equal(run('p.easyStreak'),0);
});
test('notifications aggregate overdue deadlines and do not repeat delivered ones',()=>{
 assert.deepEqual(pendingDue([100,200,300],[100],250),[200]);
 assert.deepEqual(pendingDue([100,200,300],[100,200],350),[300]);
});
test('push endpoints reject local and arbitrary hosts',()=>{
 const sub=endpoint=>({endpoint,keys:{auth:'abc',p256dh:'xyz'}});
 assert.equal(validSubscription(sub('https://fcm.googleapis.com/fcm/send/token')),true);
 for(const url of ['http://fcm.googleapis.com/x','https://127.0.0.1/x','https://fcm.googleapis.com.evil.test/x','https://example.com/x'])assert.equal(validSubscription(sub(url)),false);
});

test('newly due phrases join the active queue without hiding the current answer',()=>{
 const run=app();
 run("phrases=[normalize({id:'first',due:0}),normalize({id:'later',due:Date.now()+1000})];openReview();$('showAnswer').onclick()");
 assert.equal(run("$('answer').classList.contains('hidden')"),false);
 run.advance(2000);run('refreshReviewQueue()');
 assert.equal(run('reviewIds.length'),2);
 assert.equal(run('current().id'),'first');
 assert.equal(run("$('answer').classList.contains('hidden')"),false);
 assert.equal(run("$('reviewPosition').textContent"),'1 / 2');
 run('grade(2)');assert.equal(run('current().id'),'later');
});
test('forgotten phrases rejoin the queue when their next deadline arrives',()=>{
 const run=app();run("phrases=[normalize({id:'again',due:0})];openReview();grade(0);resetReview()");
 assert.equal(run('current()'),undefined);
 run.advance(60001);run.timers[0]();
 assert.equal(run('current().id'),'again');
 run('refreshReviewQueue();refreshReviewQueue()');
 assert.equal(run('reviewIds.slice(reviewIndex).length'),1);
});
test('one notification click exposes all overdue phrases and subsequent pushes preserve the current card',()=>{
 const run=app();run("phrases=[normalize({id:'a',due:0}),normalize({id:'b',due:0})]");
 const message=run.events.get('message')[0];message({data:{type:'OPEN_REVIEW'}});
 assert.equal(run('reviewIds.length'),2);
 run("$('showAnswer').onclick()");
 run("phrases.push(normalize({id:'c',due:0}))");message({data:{type:'REVIEW_DUE'}});
 assert.equal(run('reviewIds.length'),3);
 message({data:{type:'OPEN_REVIEW'}});
 assert.equal(run("$('answer').classList.contains('hidden')"),false);
 assert.equal(run('current().id'),'a');
});
test('background return refreshes due phrases and practice sessions keep their own queue',()=>{
 const run=app();run("phrases=[normalize({id:'a',due:Date.now()+1000})];openReview()");
 run.advance(2000);run.events.get('visibilitychange')[0]();assert.equal(run('current().id'),'a');
 run('startStudy(true);globalThis.original=JSON.stringify(reviewIds);phrases.push(normalize({id:"b",due:0}));refreshReviewQueue()');
 assert.equal(run('JSON.stringify(reviewIds)===original'),true);
 assert.equal(run('reviewIsActive()'),true);
 run("document.visibilityState='hidden'");assert.equal(run('reviewIsActive()'),false);
});

test('forgotten phrases repeat immediately before other unknown phrases and survive queue refreshes',()=>{
 const run=app();run("phrases=[normalize({id:'a',due:0}),normalize({id:'b',due:0})];openReview();grade(0)");
 assert.equal(run('current().id'),'a');assert.equal(run('reviewIndex'),0);
 assert.equal(run("$('answer').classList.contains('hidden')"),true);
 assert.equal(run("$('reviewStatus').textContent"),'Закрепление');
 run.advance(5000);run.timers[0]();assert.equal(run('current().id'),'a');
 run('grade(0);refreshReviewQueue()');assert.equal(run('current().id'),'a');
 run('grade(2)');assert.equal(run('current().id'),'b');
 assert.equal(run('reviewIds.length'),2);
});
test('practice repeats forgotten phrase immediately without changing saved learning progress',()=>{
 const run=app();run("practiceOnly=true;resetReview();globalThis.previous=current().id;globalThis.original=JSON.stringify(phrases);grade(0)");
 assert.equal(run('current().id===previous'),true);
 run('grade(0)');assert.equal(run('current().id===previous'),true);
 assert.equal(run('JSON.stringify(phrases)===original'),true);
});
test('transcription is optional, shown with the answer and editable without resetting progress',()=>{
 const run=app();
 assert.equal(run('normalize({}).transcription'),'');
 run("phrases=[normalize({id:'edited',it:'Come sta?',ru:'Как поживаете?',transcription:'ко́мэ ста?',reps:5,interval:7,due:0,easyStreak:2})];resetReview()");
 assert.equal(run("$('answerTranscription').textContent"),'ко́мэ ста?');
 assert.equal(run("$('answer').classList.contains('hidden')"),true);
 run("$('showAnswer').onclick()");assert.equal(run("$('answer').classList.contains('hidden')"),false);
 run("editPhrase(phrases[0]);$('newTranscription').value='[ˈkoːme sta]';$('addForm').onsubmit({preventDefault(){}})");
 assert.equal(run('phrases[0].transcription'),'[ˈkoːme sta]');
 assert.equal(run('phrases.length'),1);assert.equal(run('phrases[0].reps'),5);assert.equal(run('phrases[0].interval'),7);
 assert.equal(run('phrases[0].due'),0);assert.equal(run('phrases[0].easyStreak'),2);
 assert.equal(JSON.parse(run.stored.get('italiano_pwa_v1'))[0].transcription,'[ˈkoːme sta]');
});
test('transcription works for new phrases, library search and JSON round trips',async()=>{
 const run=app();
 run("$('newIt').value='Ciao';$('newRu').value='Привет';$('newTranscription').value=' ча́о ';$('addForm').onsubmit({preventDefault(){}})");
 assert.equal(run('phrases.at(-1).transcription'),'ча́о');
 run("selectFolder('folder:');$('search').value='ча́о';renderLibrary()");
 assert.equal(run("$('phraseList').children.length"),1);
 assert.equal(run("$('phraseList').children[0].children.some(child=>child.className==='transcription'&&child.textContent==='ча́о')"),true);
 run("$('export').onclick()");
 const backup=await run.backup().text();
 run(`$('file').files=[{text:async()=>${JSON.stringify(backup)}}]`);
 await run("$('file').onchange({target:$('file')})");
 assert.equal(run('phrases.at(-1).transcription'),'ча́о');
 run("$('file').files=[{text:async()=>JSON.stringify([{it:'Si',ru:'Да'}])}]");
 await run("$('file').onchange({target:$('file')})");
 assert.equal(run('phrases[0].transcription'),'');
});
test('speech starts with a language fallback while voices load, without a missing-voice warning',()=>{
 let voices=[],listener;const spoken=[];
 const speech={getVoices:()=>voices,cancel(){},speak:utterance=>spoken.push(utterance),addEventListener:(name,handler)=>{listener=handler}};
 const run=app({speech});run("speak('Ciao')");
 assert.equal(spoken[0].lang,'it-IT');assert.equal(spoken[0].text,'Ciao');
 assert.equal(run("$('toast').textContent"),undefined);
 voices=[{lang:'en-US'},{lang:'it-IT',name:'Italiano'}];listener();
 run("speak('Buongiorno')");assert.equal(spoken[1].voice.name,'Italiano');
 spoken[0].onerror({error:'synthesis-failed'});spoken[1].onerror({error:'canceled'});
 assert.equal(run("$('toast').textContent"),undefined);
 spoken[1].onerror({error:'synthesis-failed'});
 assert.match(run("$('toast').textContent"),/Не удалось озвучить/);
});

test('lesson training includes only the selected folder, including previously mastered phrases',()=>{
 const run=app();
 run("phrases=[normalize({id:'one-a',folder:'Урок 1'}),normalize({id:'one-b',folder:'Урок 1',easyStreak:5}),normalize({id:'two',folder:'Урок 2'})];selectFolder('folder:Урок 1');globalThis.original=JSON.stringify(phrases);$('practiceAny').onclick()");
 assert.equal(run('practiceTotal'),2);
 assert.equal(run("practicePool.has('one-b')"),true);
 assert.equal(run("practicePool.has('two')"),false);
 run('grade(0)');assert.equal(run('practicePool.size'),2);
 run('grade(3);grade(3)');
 assert.equal(run('current()'),undefined);assert.equal(run('practiceDone'),2);
 assert.match(run("$('emptyHint').textContent"),/Урок 1/);
 assert.equal(run('JSON.stringify(phrases)===original'),true);
 assert.equal(run("phrases.find(p=>p.id==='two').easyStreak"),0);
});
test('switching lesson restarts only that lesson; scheduled review still includes every folder',()=>{
 const run=app();
 run("phrases=[normalize({id:'one',folder:'Урок 1'}),normalize({id:'two',folder:'Урок 2'})];selectFolder('folder:Урок 1');$('practiceAny').onclick();grade(3);selectFolder('folder:Урок 2')");
 assert.equal(run('practiceTotal'),1);assert.equal(run('practiceDone'),0);assert.equal(run('current().id'),'two');
 run('openReview()');
 assert.equal(run('practiceOnly'),false);assert.equal(run('reviewIds.length'),2);
});
test('folder filtering combines with search and unfiled phrases remain available',()=>{
 const run=app();
 run("phrases=[normalize({id:'one',it:'Ciao',folder:'Урок 1'}),normalize({id:'two',it:'Ciao',folder:'Урок 2'}),normalize({id:'none',it:'Ciao'})];selectFolder('folder:Урок 1');$('search').value='ciao';renderLibrary()");
 assert.equal(run("$('phraseList').children.length"),1);
 run("selectFolder('folder:')");assert.equal(run("$('phraseList').children.length"),1);
 run("$('practiceAny').onclick()");assert.equal(run('current().id'),'none');
 assert.equal(run("normalize({cat:'Общение'}).folder"),'');
});
test('folder assignment, movement and JSON backups preserve learning progress',async()=>{
 const run=app();
 run("phrases=[normalize({id:'moved',it:'Ciao',ru:'Привет',folder:'Урок 1',cat:'Общение',reps:4,interval:7,due:12345})];renderLibrary();editPhrase(phrases[0]);$('newFolder').value='Урок 2';$('addForm').onsubmit({preventDefault(){}})");
 assert.equal(run('phrases[0].folder'),'Урок 2');assert.equal(run('phrases[0].cat'),'Общение');
 assert.equal(run('phrases[0].reps'),4);assert.equal(run('phrases[0].interval'),7);assert.equal(run('phrases[0].due'),12345);
 run("$('export').onclick()");const backup=await run.backup().text();
 assert.equal(JSON.parse(backup).phrases[0].folder,'Урок 2');
 run(`$('file').files=[{text:async()=>${JSON.stringify(backup)}}]`);await run("$('file').onchange({target:$('file')})");
 assert.equal(run('phrases[0].folder'),'Урок 2');assert.equal(run('phrases[0].due'),12345);
 run("$('newIt').value='Grazie';$('newRu').value='Спасибо';$('newFolder').value='Урок 3';$('addForm').onsubmit({preventDefault(){}})");
 assert.equal(run('phrases.at(-1).folder'),'Урок 3');assert.equal(run("$('newFolder').value"),'Урок 3');
 run("$('file').files=[{text:async()=>JSON.stringify([{it:'Si',ru:'Да'}])}]");await run("$('file').onchange({target:$('file')})");
 assert.equal(run('phrases[0].folder'),'');
});

test('section overview groups old unassigned phrases and opens only the chosen section',()=>{
 const legacy=[{id:'old',it:'Ciao',ru:'Привет',reps:4,interval:7,due:12345},{id:'lesson',it:'Grazie',ru:'Спасибо',folder:'Урок 1'}];
 const run=app({storage:{italiano_pwa_v1:JSON.stringify(legacy)}});
 assert.equal(run("$('libraryTitle').textContent"),'Разделы');
 assert.equal(run("$('phraseList').children.length"),2);
 assert.equal(run("$('phraseList').children.some(card=>card.children[0].textContent==='Фразы без раздела')"),true);
 assert.equal(run("$('phraseList').children.some(card=>card.children.some(child=>child.className==='italian'))"),false);
 run("$('phraseList').children.find(card=>card.children[0].textContent==='Фразы без раздела').onclick()");
 assert.equal(run("$('libraryTitle').textContent"),'Фразы без раздела');
 assert.equal(run("$('phraseList').children.length"),1);
 assert.equal(run('phrases[0].reps'),4);assert.equal(run('phrases[0].due'),12345);
 run("$('trainSection').onclick()");assert.equal(run('practiceTotal'),1);assert.equal(run('current().id'),'old');
});
test('returning to sections preserves training choice and search finds matching sections',()=>{
 const run=app();
 run("phrases=[normalize({id:'one',it:'Ciao',folder:'Урок 1'}),normalize({id:'two',it:'Grazie',folder:'Урок 2'})];selectFolder('folder:Урок 1');$('backToSections').onclick()");
 assert.equal(run('librarySection'),null);assert.equal(run('selectedFolder'),'Урок 1');
 run("$('search').value='grazie';renderLibrary()");assert.equal(run("$('phraseList').children.length"),1);
 assert.equal(run("$('phraseList').children[0].children[0].textContent"),'Урок 2');
 assert.equal(run("normalize({folder:'Фразы без раздела'}).folder"),'');
});

test('section browsing and practice share one tab with a return to the same phrase list',()=>{
 const run=app();run("phrases=[normalize({id:'a',folder:'Урок 1'}),normalize({id:'b',folder:'Урок 1'}),normalize({id:'c',folder:'Урок 2'})];selectFolder('folder:Урок 1')");
 assert.equal(run('reviewIsActive()'),false);
 assert.equal(run("$('sectionContent').classList.contains('hidden')"),false);
 run("$('trainSection').onclick()");
 assert.equal(run('activeTab'),'library');assert.equal(run('studySession'),true);assert.equal(run('reviewIsActive()'),true);
 assert.equal(run("$('review').classList.contains('hidden')"),false);
 assert.equal(run("$('sectionContent').classList.contains('hidden')"),true);
 assert.equal(run('practiceTotal'),2);
 run("$('backToSections').onclick()");
 assert.equal(run('studySession'),false);assert.equal(run('reviewIsActive()'),false);
 assert.equal(run('librarySection'),'Урок 1');assert.equal(run("$('phraseList').children.length"),2);
 run("$('backToSections').onclick()");assert.equal(run('librarySection'),null);
});
test('scheduled review launches from the shared page and from notifications without a review tab',()=>{
 const run=app();run("phrases=[normalize({id:'a',folder:'Урок 1'}),normalize({id:'b',folder:'Урок 2'})];resetReview();renderLibrary()");
 assert.equal(run('activeTab'),'library');assert.equal(run('studySession'),false);assert.equal(run('practiceOnly'),false);assert.equal(run('reviewIds.length'),2);
 run("$('showAnswer').onclick();openReview()");assert.equal(run("$('answer').classList.contains('hidden')"),false);
 run("$('backToSections').onclick();selectFolder('folder:Урок 1');$('trainSection').onclick();openReview()");
 assert.equal(run('practiceOnly'),false);assert.equal(run('reviewIds.length'),2);assert.equal(run('librarySection'),null);
});
test('scheduled card appears when due and completed section practice can restart',()=>{
 const run=app();run("phrases=[normalize({id:'a',folder:'Урок 1',due:Date.now()+1000})];renderLibrary();refreshReviewQueue()");
 assert.equal(run("$('review').classList.contains('hidden')"),true);
 run.advance(1500);run('refreshReviewQueue()');assert.equal(run("$('review').classList.contains('hidden')"),false);
 assert.match(run("$('phraseList').children[0].children[1].textContent"),/к повторению: 1/);
 run("selectFolder('folder:Урок 1');$('trainSection').onclick();grade(3)");
 assert.equal(run('current()'),undefined);assert.equal(run("$('practiceAny').classList.contains('hidden')"),false);
 run("$('practiceAny').onclick()");assert.equal(run('practiceTotal'),1);assert.equal(run('practiceDone'),0);assert.equal(run('current().id'),'a');
});

test('overview immediately shows scheduled card beside sections and hides it after the last answer',()=>{
 const run=app();run("phrases=[normalize({id:'a',ru:'Привет',folder:'Урок 1'}),normalize({id:'b',folder:'Урок 2'})];resetReview();renderLibrary()");
 assert.equal(run("$('review').classList.contains('hidden')"),false);
 assert.equal(run("$('sectionContent').classList.contains('hidden')"),false);
 assert.equal(run("$('question').textContent"),'Привет');
 assert.equal(run("$('reviewPosition').textContent"),'1 / 2');
 assert.equal(run('reviewIsActive()'),true);
 run("$('showAnswer').onclick();grade(2)");assert.equal(run("$('reviewPosition').textContent"),'2 / 2');
 run('grade(2)');assert.equal(run("$('review').classList.contains('hidden')"),true);
 assert.equal(run("$('sectionContent').classList.contains('hidden')"),false);
 assert.equal(run('reviewIsActive()'),false);
 run('phrases[0].due=Date.now();refreshReviewQueue()');
 assert.equal(run("$('review').classList.contains('hidden')"),false);
 assert.equal(run("$('reviewPosition').textContent"),'1 / 1');
});
test('idle overview has no scheduled card, including when opened from a stale notification',()=>{
 const run=app();run("phrases=[normalize({id:'later',due:Date.now()+60000})];resetReview();renderLibrary();openReview()");
 assert.equal(run('studySession'),false);assert.equal(run('reviewIsActive()'),false);
 assert.equal(run("$('review').classList.contains('hidden')"),true);
 assert.equal(run("$('sectionContent').classList.contains('hidden')"),false);
});

test('canceling section deletion keeps every phrase, selection and progress intact',()=>{
 const run=app();
 run("phrases=[normalize({id:'a',it:'Ciao',folder:'Урок 1',reps:4,due:12345}),normalize({id:'b',it:'Grazie',folder:'Урок 1'}),normalize({id:'c',folder:'Урок 2'})];selectFolder('folder:Урок 1');$('search').value='ciao';renderLibrary();globalThis.original=JSON.stringify(phrases);confirm=message=>{globalThis.warning=message;return false};$('deleteSection').onclick()");
 assert.equal(run('JSON.stringify(phrases)===original'),true);
 assert.equal(run('librarySection'),'Урок 1');assert.equal(run('selectedFolder'),'Урок 1');
 assert.match(run('warning'),/В разделе фраз: 2/);assert.match(run('warning'),/прогрессом/);
 assert.equal(run("$('search').value"),'ciao');
});
test('confirmed deletion removes the whole section despite search, saves other progress and refreshes reminders',()=>{
 const run=app();
 run("phrases=[normalize({id:'a',it:'Ciao',folder:'Урок 1'}),normalize({id:'b',it:'Grazie',folder:'Урок 1'}),normalize({id:'c',folder:'Урок 2',reps:5,interval:7,due:12345})];selectFolder('folder:Урок 1');$('search').value='ciao';renderLibrary();globalThis.other=JSON.stringify(phrases[2]);globalThis.syncs=0;syncReminders=()=>{syncs++};$('deleteSection').onclick()");
 assert.equal(run('phrases.length'),1);assert.equal(run('JSON.stringify(phrases[0])===other'),true);
 assert.equal(run('syncs'),1);assert.equal(run('librarySection'),null);assert.equal(run('selectedFolder'),null);
 assert.equal(run("$('search').value"),'');assert.equal(run("$('newFolder').value"),'');
 assert.equal(run("$('deleteSection').classList.contains('hidden')"),true);
 assert.equal(JSON.parse(run.stored.get('italiano_pwa_v1')).length,1);
 assert.equal(run("reviewIds.includes('a')||reviewIds.includes('b')"),false);
 assert.equal(run("$('folderNames').children.some(option=>option.value==='Урок 1')"),false);
});
test('deleting unassigned phrases is limited to that section and clears a deleted edit draft',()=>{
 const run=app();
 run("phrases=[normalize({id:'unassigned',it:'Ciao',ru:'Привет'}),normalize({id:'kept',folder:'Урок 1'})];editPhrase(phrases[0]);selectFolder('folder:');$('deleteSection').onclick()");
 assert.equal(run('phrases.length'),1);assert.equal(run('phrases[0].id'),'kept');assert.equal(run('editingId'),null);
});
test('failed persistence rolls section deletion back without updating reminders',()=>{
 const run=app();
 run("phrases=[normalize({id:'a',folder:'Урок 1'})];selectFolder('folder:Урок 1');globalThis.syncs=0;syncReminders=()=>{syncs++};localStorage.setItem=()=>{throw Error('Quota exceeded')};$('deleteSection').onclick()");
 assert.equal(run('phrases.length'),1);assert.equal(run('librarySection'),'Урок 1');assert.equal(run('syncs'),0);
 assert.match(run("$('toast').textContent"),/Не удалось сохранить/);
});

test('section title edits only after a hold; taps, movement, scrolling and canceled touches do not edit',()=>{
 const run=app();run("phrases=[normalize({id:'a',folder:'Урок 1'})];selectFolder('folder:Урок 1')");
 const down=()=>run("$('libraryTitle').onpointerdown({pointerType:'touch',button:0,isPrimary:true,pointerId:1,clientX:10,clientY:10})");
 down();run.events.get('pointerup')[0]();run.fireTimeouts(650);assert.equal(run('sectionRename'),null);
 down();run.events.get('pointermove')[0]({pointerId:1,clientX:10,clientY:30});run.fireTimeouts(650);assert.equal(run('sectionRename'),null);
 down();run.events.get('scroll')[0]();run.fireTimeouts(650);assert.equal(run('sectionRename'),null);
 down();run.events.get('pointercancel')[0]();run.fireTimeouts(650);assert.equal(run('sectionRename'),null);
 down();run.events.get('pointerdown').at(-1)({pointerId:2});run.fireTimeouts(650);assert.equal(run('sectionRename'),null);
 down();run.fireTimeouts(650);assert.equal(run('sectionRename.section'),'Урок 1');
 assert.equal(run("$('renameSectionForm').classList.contains('hidden')"),false);
 assert.equal(run("$('sectionName').value"),'Урок 1');
});
test('renaming updates every phrase in the section, preferences and drafts without changing progress',()=>{
 const run=app();
 run("phrases=[normalize({id:'a',folder:'Урок 1',reps:4,interval:7,due:12345,transcription:'чао'}),normalize({id:'b',folder:'Урок 1',easyStreak:3}),normalize({id:'kept',folder:'Урок 2',due:90000})];selectFolder('folder:Урок 1');globalThis.original=JSON.stringify(phrases);globalThis.kept=JSON.stringify(phrases[2]);beginSectionRename();$('sectionName').value=' Основы ';$('renameSectionForm').onsubmit({preventDefault(){}})");
 assert.equal(run('librarySection'),'Основы');assert.equal(run('selectedFolder'),'Основы');assert.equal(run('sectionRename'),null);
 assert.equal(run("$('newFolder').value"),'Основы');assert.equal(run('phrases.filter(p=>p.folder===\'Основы\').length'),2);
 assert.equal(run('JSON.stringify(phrases[2])===kept'),true);
 assert.equal(run("JSON.stringify(phrases.map(p=>p.id==='kept'?p:{...p,folder:'Урок 1'}))===original"),true);
 assert.equal(JSON.parse(run.stored.get('italiano_pwa_v1'))[0].folder,'Основы');
 assert.equal(JSON.parse(run.stored.get('italiano_folder_selection')),'Основы');
 run("$('trainSection').onclick()");assert.equal(run('practiceTotal'),2);assert.equal(run('practiceFolder'),'Основы');
});
test('rename cancellation and keyboard Escape keep data unchanged; double click starts editing',()=>{
 const run=app();run("phrases=[normalize({id:'a',folder:'Урок 1'})];selectFolder('folder:Урок 1');globalThis.original=JSON.stringify(phrases);$('libraryTitle').ondblclick({});$('sectionName').value='Не сохранять';$('renameSectionForm').onkeydown({key:'Escape',preventDefault(){}})");
 assert.equal(run('sectionRename'),null);assert.equal(run('JSON.stringify(phrases)===original'),true);
 run("beginSectionRename();$('sectionName').value='Не сохранять';$('cancelSectionRename').onclick()");
 assert.equal(run('sectionRename'),null);assert.equal(run('JSON.stringify(phrases)===original'),true);
});
test('empty or duplicate section names never merge sections or change saved phrases',()=>{
 const run=app();run("phrases=[normalize({id:'a',folder:'Урок 1'}),normalize({id:'b',folder:'Урок 2'})];selectFolder('folder:Урок 1');globalThis.original=JSON.stringify(phrases);beginSectionRename();$('sectionName').value='  ';$('renameSectionForm').onsubmit({preventDefault(){}})");
 assert.match(run("$('renameSectionError').textContent"),/Введите название/);
 run("$('sectionName').value='Урок 2';$('renameSectionForm').onsubmit({preventDefault(){}})");
 assert.match(run("$('renameSectionError').textContent"),/уже существует/);assert.equal(run('JSON.stringify(phrases)===original'),true);
 assert.notEqual(run('sectionRename'),null);
});
test('renaming the unassigned section moves its phrases and preserves their progress',()=>{
 const run=app();run("phrases=[normalize({id:'a',reps:4,due:12345}),normalize({id:'b',folder:'Урок 2'})];selectFolder('folder:');beginSectionRename();$('sectionName').value='Первый урок';$('renameSectionForm').onsubmit({preventDefault(){}})");
 assert.equal(run('phrases[0].folder'),'Первый урок');assert.equal(run('phrases[0].reps'),4);assert.equal(run('phrases[0].due'),12345);
 assert.equal(run('phrases[1].folder'),'Урок 2');
});
test('failed save rolls a rename back and keeps the editor available for retry',()=>{
 const run=app();run("phrases=[normalize({id:'a',folder:'Урок 1'})];selectFolder('folder:Урок 1');beginSectionRename();$('sectionName').value='Новое название';localStorage.setItem=()=>{throw Error('Quota exceeded')};$('renameSectionForm').onsubmit({preventDefault(){}})");
 assert.equal(run('phrases[0].folder'),'Урок 1');assert.equal(run('librarySection'),'Урок 1');assert.equal(run('selectedFolder'),'Урок 1');
 assert.notEqual(run('sectionRename'),null);assert.match(run("$('renameSectionError').textContent"),/Не удалось сохранить/);
});

test('navigation cancels a pending hold and background queue updates preserve a rename draft',()=>{
 const run=app();run("phrases=[normalize({id:'a',folder:'Урок 1'})];selectFolder('folder:Урок 1');$('libraryTitle').onpointerdown({pointerType:'touch',button:0,isPrimary:true,pointerId:1,clientX:10,clientY:10});showTab('manage')");
 run.fireTimeouts(650);assert.equal(run('sectionRename'),null);
 run("showTab('library');selectFolder('folder:Урок 1');beginSectionRename();$('sectionName').value='Черновик';phrases.push(normalize({id:'due',folder:'Урок 2'}));refreshReviewQueue()");
 assert.equal(run('sectionRename.section'),'Урок 1');assert.equal(run("$('sectionName').value"),'Черновик');
});


test('section combobox lists default and named sections, filters prefixes and offers creation',()=>{
 const run=app();run("phrases=[normalize({folder:'Урок 1'}),normalize({folder:'Урок 2'}),normalize({folder:'Другой'})];$('newFolder').onfocus()");
 assert.equal(run("$('folderNames').children.map(b=>b.textContent).join('|')"),'Фразы без раздела|Другой|Урок 1|Урок 2');
 run("$('newFolder').value='ур';$('newFolder').oninput()");
 assert.equal(run("$('folderNames').children.map(b=>b.textContent).join('|')"),'Урок 1|Урок 2|Добавить «ур»');
 run("$('newFolder').value='Урок 1';$('newFolder').oninput()");assert.equal(run("$('folderNames').children.length"),1);
 run("$('newFolder').value='Новый';$('newFolder').oninput();renderLibrary()");
 assert.equal(run("$('newFolder').value"),'Новый');assert.equal(run("$('folderNames').children[0].textContent"),'Добавить «Новый»');
 run("$('folderNames').children[0].onclick();$('newIt').value='Ciao';$('newRu').value='Привет';$('addForm').onsubmit({preventDefault(){}})");
 assert.equal(run('phrases.at(-1).folder'),'Новый');assert.equal(run('folderMenuOpen'),false);
});
test('combobox keyboard navigation selects a section and Escape closes without losing input',()=>{
 const run=app();run("phrases=[normalize({folder:'Урок 1'})];$('newFolder').onfocus();$('newFolder').onkeydown({key:'ArrowDown',preventDefault(){}});$('newFolder').onkeydown({key:'ArrowDown',preventDefault(){}});$('newFolder').onkeydown({key:'Enter',preventDefault(){}})");
 assert.equal(run("$('newFolder').value"),'Урок 1');assert.equal(run('folderMenuOpen'),false);
 run("$('newFolder').value='Черновик';$('newFolder').oninput();$('newFolder').onkeydown({key:'Escape',preventDefault(){}})");
 assert.equal(run("$('newFolder').value"),'Черновик');assert.equal(run('folderMenuOpen'),false);
});
test('holding the mouse does not rename a section; double click does',()=>{
 const run=app();run("phrases=[normalize({folder:'Урок 1'})];selectFolder('folder:Урок 1');$('libraryTitle').onpointerdown({pointerType:'mouse',button:0,isPrimary:true,pointerId:1})");
 run.fireTimeouts(650);assert.equal(run('sectionRename'),null);
 run("$('libraryTitle').ondblclick({})");assert.equal(run('sectionRename.section'),'Урок 1');
});


test('practice returns hard phrases after 2–4 other cards and good phrases after 6–10',()=>{
 for(const [gradeValue,min,max] of [[1,2,4],[2,6,10]]){
  for(let attempt=0;attempt<20;attempt++){
   const run=app();run("phrases=Array.from({length:30},(_,i)=>normalize({id:String(i)}));practiceOnly=true;resetReview();globalThis.target=current().id;globalThis.original=JSON.stringify(phrases)");
   run(`grade(${gradeValue})`);let gap=0;
   while(run('current().id!==target')&&gap<30){run('grade(3)');gap++}
   assert.ok(gap>=min&&gap<=max,`grade ${gradeValue}: ${gap} intervening cards`);
   assert.equal(run('JSON.stringify(phrases)===original'),true);
  }
 }
});
test('hard phrases return promptly even when every card is marked hard',()=>{
 const run=app();run("phrases=Array.from({length:30},(_,i)=>normalize({id:String(i)}));practiceOnly=true;resetReview();globalThis.target=current().id;grade(1)");
 let gap=0;while(run('current().id!==target')&&gap<30){run('grade(1)');gap++}
 assert.ok(gap>=2&&gap<=4,`hard card returned after ${gap} other cards`);
});
test('small practice pools shorten gaps and easy removes pending returns',()=>{
 const run=app();run("phrases=[normalize({id:'a'}),normalize({id:'b'})];practiceOnly=true;resetReview();globalThis.first=current().id;grade(1);grade(2)");
 assert.equal(run('current().id===first'),true);
 run('grade(3)');assert.equal(run('practiceReturns.has(first)'),false);
 run('grade(1)');assert.notEqual(run('current().id'),run('first'));
 run('grade(3)');assert.equal(run('current()'),undefined);assert.equal(run('practiceReturns.size'),0);
});


test('system Back follows hierarchy regardless of tab visit order',()=>{
 const run=app({history:true});run("phrases=[normalize({id:'a',folder:'Урок 1'}),normalize({id:'b',folder:'Урок 1'})];renderLibrary();selectFolder('folder:Урок 1');$('trainSection').onclick();document.querySelector('[data-tab=manage]').click();history.back()");
 assert.equal(run('studySession'),false);assert.equal(run('librarySection'),null);assert.equal(run('activeTab'),'library');
 run("selectFolder('folder:Урок 1');$('trainSection').onclick();history.back()");
 assert.equal(run('studySession'),false);assert.equal(run('librarySection'),'Урок 1');
 run('history.back()');assert.equal(run('librarySection'),null);
});
test('screen Back buttons use history and editing returns to its original section',()=>{
 const run=app({history:true});run("phrases=[normalize({id:'a',folder:'Урок 1'})];renderLibrary();selectFolder('folder:Урок 1');editPhrase(phrases[0]);history.back()");
 assert.equal(run('activeTab'),'library');assert.equal(run('librarySection'),'Урок 1');assert.equal(run('editingId'),null);
 run("$('trainSection').onclick();$('backToSections').onclick()");assert.equal(run('studySession'),false);
 run("$('backToSections').onclick()");assert.equal(run('librarySection'),null);
});

test('invalid text backups cannot replace existing phrases',async()=>{
 const run=app();run("globalThis.previous=JSON.stringify(phrases);window.italianoTexts={validateImport(){throw Error('Invalid text backup')},exportRecords(){return []}};$('file').files=[{text:async()=>JSON.stringify({version:5,phrases:[{it:'Nuovo',ru:'Новое'}],texts:[{}]})}]");
 await run("$('file').onchange({target:$('file')})");assert.equal(run('JSON.stringify(phrases)===previous'),true);
});
test('older backups preserve text library; text storage failures roll phrase storage back',async()=>{
 const run=app();run("globalThis.textImports=0;window.italianoTexts={exportRecords(){return []},validateImport(){},importRecords(){textImports++;throw Error('Quota exceeded')}};$('file').files=[{text:async()=>JSON.stringify({phrases:[{it:'Ciao',ru:'Привет'}]})}]");
 await run("$('file').onchange({target:$('file')})");assert.equal(run('textImports'),0);assert.equal(run('phrases[0].it'),'Ciao');
 run("globalThis.previous=JSON.stringify(phrases);$('file').files=[{text:async()=>JSON.stringify({version:5,phrases:[{it:'Nuovo',ru:'Новое'}],texts:[]})}]");
 await run("$('file').onchange({target:$('file')})");assert.equal(run('JSON.stringify(phrases)===previous'),true);assert.equal(run('localStorage.getItem(KEY)===previous'),true);
});


test('tab switching never accumulates a chronological back stack',()=>{
 const run=app({history:true});
 for(let i=0;i<5;i++)run("document.querySelector('[data-tab=texts]').click();document.querySelector('[data-tab=manage]').click()");
 assert.equal(run('history.state.mioDepth'),1);assert.equal(run('history.length'),2);
 run('history.back()');assert.equal(run('activeTab'),'library');assert.equal(run('librarySection'),null);
});
test('forward resumes practice progress but the next Back still returns to its section',()=>{
 const run=app({history:true});run("phrases=[normalize({id:'a',folder:'Урок 1'}),normalize({id:'b',folder:'Урок 1'})];selectFolder('folder:Урок 1');$('trainSection').onclick();grade(3);history.back();history.forward()");
 assert.equal(run('studySession'),true);assert.equal(run('practiceDone'),1);assert.equal(run('practicePool.size'),1);
 run('history.back()');assert.equal(run('studySession'),false);assert.equal(run('librarySection'),'Урок 1');
});


test('reload restores a section, practice progress and revealed answer without rebuilding history',()=>{
 const run=app({history:true});run("phrases=[normalize({id:'a',folder:'Урок 1'}),normalize({id:'b',folder:'Урок 1'})];save();selectFolder('folder:Урок 1');$('trainSection').onclick();grade(3);$('showAnswer').onclick()");
 const restored=app({history:true,historyState:JSON.parse(run('JSON.stringify(history.state)')),storage:Object.fromEntries(run.stored)});
 assert.equal(restored('librarySection'),'Урок 1');assert.equal(restored('studySession'),true);
 assert.equal(restored('practiceDone'),1);assert.equal(restored('practicePool.size'),1);
 assert.equal(restored("$('answer').classList.contains('hidden')"),false);
 assert.equal(restored('history.length'),1);assert.equal(restored('history.state.mioDepth'),2);
});
test('typing captures unsaved form fields and reload restores the editor',()=>{
 const run=app({history:true});run("phrases=[normalize({id:'a',it:'Ciao',ru:'Привет',folder:'Урок 1'})];save();editPhrase(phrases[0]);$('newRu').value='Черновик';$('newTranscription').value='чао'");
 run.events.get('input')[0]();
 const restored=app({history:true,historyState:JSON.parse(run('JSON.stringify(history.state)')),storage:Object.fromEntries(run.stored)});
 assert.equal(restored('activeTab'),'manage');assert.equal(restored('editingId'),'a');
 assert.equal(restored("$('newRu').value"),'Черновик');assert.equal(restored("$('newTranscription').value"),'чао');
});

test('unsaved text blocks tab navigation until the user chooses to leave',()=>{
 const run=app({history:true});run("document.querySelector('[data-tab=texts]').click();window.italianoTexts={currentId:'draft',beforeLeave(proceed){globalThis.leaveText=proceed;return false}};document.querySelector('[data-tab=manage]').click()");
 assert.equal(run('activeTab'),'texts');assert.equal(run('typeof leaveText'),'function');
 run('leaveText()');assert.equal(run('activeTab'),'manage');assert.equal(run('history.state.mioDepth'),1);
});
test('system Back can be canceled for a text draft without breaking its hierarchy',()=>{
 const run=app({history:true});run("document.querySelector('[data-tab=texts]').click();window.italianoTexts={currentId:null,hasPending:false,beforeLeave(){return true},restore(id){this.currentId=id}};navigate(()=>{window.italianoTexts.currentId='draft'});window.italianoTexts.hasPending=true;window.italianoTexts.beforeLeave=proceed=>{globalThis.leaveText=proceed;return false};history.back()");
 assert.equal(run('activeTab'),'texts');assert.equal(run('history.state.mioDepth'),2);assert.equal(run('history.state.view.text'),'draft');
 run('window.italianoTexts.hasPending=false;leaveText()');assert.equal(run('activeTab'),'texts');assert.equal(run('history.state.mioDepth'),1);assert.equal(run('window.italianoTexts.currentId'),null);
 run('history.back()');assert.equal(run('activeTab'),'library');
});
