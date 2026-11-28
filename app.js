'use strict';
const KEY='italiano_pwa_v1', OLD='italiano_phrases_v1', MIN=60000, DAY=86400000;
const starters=[['Scusi, non parlo bene italiano.','Извините, я плохо говорю по-итальянски.'],['Non capisco.','Я не понимаю.'],['Può ripetere, per favore?','Можете повторить, пожалуйста?'],['Parla inglese?','Вы говорите по-английски?']];
const $=id=>document.getElementById(id);
function normalize(p,i){return {id:typeof p.id==='string'?p.id:crypto.randomUUID(),it:String(p.it||''),ru:String(p.ru||''),transcription:String(p.transcription||'').slice(0,2000),cat:String(p.cat||'Общение').slice(0,60),folder:normalizeFolder(p.folder),reps:Math.max(0,Number(p.reps)||0),interval:Math.max(0,Number(p.interval)||0),ease:Math.max(1.3,Number(p.ease)||2.5),due:Math.max(0,Number(p.due)||0),easyStreak:Math.max(0,Number(p.easyStreak)||0),lastGrade:[0,1,2,3].includes(p.lastGrade)?p.lastGrade:null,lapses:Math.max(0,Number(p.lapses)||0)}}
function read(){try{let stored=JSON.parse(localStorage.getItem(KEY));if(Array.isArray(stored))return stored.map(normalize)}catch{}try{let old=JSON.parse(localStorage.getItem(OLD));if(Array.isArray(old))return old.map(normalize)}catch{}return starters.map(([it,ru])=>normalize({it,ru,cat:'Общение'}))}
let sectionRename=null,titleHold=null;
let practiceStep=0,practiceReturns=new Map();
let activeTab='library',editingId=null,retryReviewId=null,selectedFolder=null,practiceFolder=null,librarySection=null,studySession=false;
try{const folder=JSON.parse(localStorage.getItem('italiano_folder_selection'));if(folder===null||typeof folder==='string')selectedFolder=folder}catch{}
let phrases=read(), reviewIds=[],reviewIndex=0,practiceOnly=false,installPrompt=null,practicePool=new Map(),practiceTotal=0,practiceDone=0;
function save(){try{localStorage.setItem(KEY,JSON.stringify(phrases));syncReminders();return true}catch{toast('Не удалось сохранить. Сделайте экспорт JSON.');return false}}
function toast(msg){let t=$('toast');t.textContent=msg;t.style.display='block';clearTimeout(window._toastTimer);window._toastTimer=setTimeout(()=>t.style.display='none',2800)}
function node(tag,cls,text){let e=document.createElement(tag);if(cls)e.className=cls;if(text!==undefined)e.textContent=text;return e}
let italianVoice=null,speechSequence=0,activeSpeech=null;
function refreshSpeechVoice(){
  if(!('speechSynthesis' in window))return;
  const voices=speechSynthesis.getVoices();
  const language=voice=>voice.lang.toLowerCase().replace(/_/g,'-');
  italianVoice=voices.find(voice=>language(voice)==='it-it')||voices.find(voice=>/^it(?:-|$)/.test(language(voice)))||null;
}
function speak(text){
  if(!('speechSynthesis' in window)){toast('Синтез речи недоступен');return}
  const sequence=++speechSequence;
  speechSynthesis.cancel();
  refreshSpeechVoice();
  const utterance=new SpeechSynthesisUtterance(text);
  utterance.lang='it-IT';
  utterance.rate=Number($('speechRate').value)||.85;
  if(italianVoice)utterance.voice=italianVoice;
  // An empty voice list can mean the browser is still loading it. Let the
  // speech engine select the language instead of reporting a missing voice.
  utterance.onerror=event=>{
    if(sequence!==speechSequence||['canceled','interrupted'].includes(event.error))return;
    activeSpeech=null;
    toast('Не удалось озвучить фразу. Проверьте подключение и настройки синтеза речи устройства.');
  };
  utterance.onend=()=>{if(sequence===speechSequence)activeSpeech=null};
  activeSpeech=utterance;
  speechSynthesis.speak(utterance);
}
if('speechSynthesis' in window){
  refreshSpeechVoice();
  speechSynthesis.addEventListener('voiceschanged',refreshSpeechVoice);
}
function dueLabel(p){if(p.reps===0&&p.due===0)return 'Новая';let diff=p.due-Date.now();if(diff<=0)return 'Повторить сейчас';if(diff<DAY)return 'Через '+Math.max(1,Math.ceil(diff/MIN))+' мин';return 'Через '+Math.ceil(diff/DAY)+' дн'}
function normalizeFolder(value){const name=String(value||'').trim().slice(0,60);return name==='Фразы без раздела'?'':name}
function folderLabel(folder){return folder===null?'Все разделы':folder||'Фразы без раздела'}
function inFolder(p,folder){return folder===null||p.folder===folder}
function practicePhrases(){return phrases.filter(p=>inFolder(p,selectedFolder)&&(selectedFolder!==null||p.easyStreak<3))}
let folderMenuOpen=false,folderMenuQuery='',folderOptionIndex=-1;
function closeFolderMenu(){
  folderMenuOpen=false;folderOptionIndex=-1;
  $('folderNames').classList.add('hidden');
  $('newFolder').setAttribute('aria-expanded','false');
  $('newFolder').removeAttribute('aria-activedescendant');
}
function chooseFolder(folder){$('newFolder').value=folder;closeFolderMenu();refreshNavigationState()}
function renderFolderMenu(query=''){
  folderMenuOpen=true;folderMenuQuery=query;folderOptionIndex=-1;
  const names=['',...new Set(phrases.map(p=>p.folder).filter(Boolean))];
  names.splice(1,names.length-1,...names.slice(1).sort((a,b)=>a.localeCompare(b,'ru',{numeric:true})));
  const text=query.trim(),prefix=text.toLocaleLowerCase('ru');
  const options=names.filter(name=>folderLabel(name).toLocaleLowerCase('ru').startsWith(prefix)).map(name=>({label:folderLabel(name),value:name}));
  if(text&&!names.some(name=>folderLabel(name).toLocaleLowerCase('ru')===prefix))options.push({label:'Добавить «'+text+'»',value:text});
  $('folderNames').replaceChildren(...options.map((option,index)=>{
    const button=node('button','',option.label);button.type='button';button.id='folder-option-'+index;
    button.setAttribute('role','option');button.setAttribute('aria-selected','false');
    button.onmousedown=event=>event.preventDefault();
    button.onclick=()=>{chooseFolder(option.value);$('newFolder').focus();closeFolderMenu()};
    button.folderValue=option.value;return button;
  }));
  $('folderNames').classList.remove('hidden');$('newFolder').setAttribute('aria-expanded','true');
  $('newFolder').removeAttribute('aria-activedescendant');
}
$('newFolder').onfocus=()=>renderFolderMenu();
$('newFolder').onclick=()=>renderFolderMenu();
$('newFolder').oninput=()=>renderFolderMenu($('newFolder').value);
$('folderPicker').onfocusout=event=>{if(!$('folderPicker').contains(event.relatedTarget))closeFolderMenu()};
document.addEventListener('pointerdown',event=>{if(!$('folderPicker').contains(event.target))closeFolderMenu()});
$('newFolder').onkeydown=event=>{
  if(event.key==='Escape'){event.preventDefault();closeFolderMenu();return}
  if(event.key==='ArrowDown'||event.key==='ArrowUp'){
    event.preventDefault();if(!folderMenuOpen)renderFolderMenu();
    const options=[...$('folderNames').children];if(!options.length)return;
    folderOptionIndex=(folderOptionIndex+(event.key==='ArrowDown'?1:folderOptionIndex<0?0:-1)+options.length)%options.length;
    options.forEach((option,index)=>option.setAttribute('aria-selected',String(index===folderOptionIndex)));
    const option=options[folderOptionIndex];$('newFolder').setAttribute('aria-activedescendant',option.id);option.scrollIntoView({block:'nearest'});
  }else if(event.key==='Enter'&&folderMenuOpen){
    event.preventDefault();const options=[...$('folderNames').children];
    if(folderOptionIndex>=0)chooseFolder(options[folderOptionIndex].folderValue);
    else chooseFolder(normalizeFolder($('newFolder').value));
  }
};
function renderFolderControls(){
  const counts=new Map();for(const p of phrases)counts.set(p.folder,(counts.get(p.folder)||0)+1);
  const folders=[...counts.keys()].filter(Boolean).sort((a,b)=>a.localeCompare(b,'ru',{numeric:true}));
  if(selectedFolder!==null&&selectedFolder!==''&&!folders.includes(selectedFolder))selectedFolder=null;
  if(librarySection!==null&&!counts.has(librarySection))librarySection=null;
  if(folderMenuOpen)renderFolderMenu(folderMenuQuery);
  $('practiceAny').disabled=practicePhrases().length===0;
}
function selectFolder(value){
  selectedFolder=value==='all'?null:value.slice('folder:'.length);
  librarySection=selectedFolder;
  localStorage.setItem('italiano_folder_selection',JSON.stringify(selectedFolder));
  renderLibrary();
  if(editingId===null)$('newFolder').value=selectedFolder||'';
  if(practiceOnly)resetReview();
}
function canRenameSection(){return activeTab==='library'&&librarySection!==null&&!studySession}
function cancelTitleHold(){if(titleHold){clearTimeout(titleHold.timer);titleHold=null}}
function syncSectionRenameUI(){
  const available=canRenameSection();
  if(sectionRename&&(!available||sectionRename.section!==librarySection))sectionRename=null;
  const editing=sectionRename!==null;
  $('sectionHeading').classList.toggle('hidden',editing);
  $('renameSectionForm').classList.toggle('hidden',!editing);
  $('libraryTitle').classList.toggle('renameable-title',available&&!editing);
  $('libraryTitle').tabIndex=available?0:-1;
  $('trainSection').classList.toggle('hidden',librarySection===null||studySession||editing);
  $('deleteSection').classList.toggle('hidden',librarySection===null||studySession||editing);
}
function beginSectionRename(){
  cancelTitleHold();
  if(!canRenameSection()||sectionRename)return;
  sectionRename={section:librarySection};
  $('sectionName').value=folderLabel(librarySection);
  $('renameSectionError').textContent='';$('renameSectionError').classList.add('hidden');
  syncSectionRenameUI();$('sectionName').focus();$('sectionName').select();
}
function cancelSectionRename(focus=false){
  cancelTitleHold();sectionRename=null;syncSectionRenameUI();
  if(focus&&canRenameSection())$('libraryTitle').focus();
}
function sectionRenameError(message){
  $('renameSectionError').textContent=message;$('renameSectionError').classList.remove('hidden');
  $('sectionName').focus();
}
$('renameSectionForm').onsubmit=event=>{
  event.preventDefault();
  if(!sectionRename||!canRenameSection()||sectionRename.section!==librarySection)return;
  const name=$('sectionName').value.trim(),previousName=sectionRename.section;
  if(!name){sectionRenameError('Введите название раздела.');return}
  if(name.length>60){sectionRenameError('Название должно быть не длиннее 60 символов.');return}
  const nameValue=normalizeFolder(name);
  if(nameValue===previousName){cancelSectionRename(true);return}
  if(phrases.some(p=>p.folder===nameValue)){sectionRenameError('Раздел с таким названием уже существует. Выберите другое название.');return}
  if(!phrases.some(p=>p.folder===previousName)){cancelSectionRename();renderLibrary();return}
  const previous=phrases;
  phrases=phrases.map(p=>p.folder===previousName?{...p,folder:nameValue}:p);
  if(!save()){phrases=previous;sectionRenameError('Не удалось сохранить название. Повторите попытку.');return}
  librarySection=nameValue;
  if(selectedFolder===previousName){selectedFolder=nameValue;try{localStorage.setItem('italiano_folder_selection',JSON.stringify(nameValue))}catch{}}
  if(practiceFolder===previousName)practiceFolder=nameValue;
  if(normalizeFolder($('newFolder').value)===previousName)$('newFolder').value=nameValue;
  const query=$('search').value.toLocaleLowerCase().trim();
  if(!phrases.some(p=>p.folder===nameValue&&matchesSearch(p,query)))$('search').value='';
  sectionRename=null;renderLibrary();$('libraryTitle').focus();toast('Раздел переименован');
};
$('cancelSectionRename').onclick=()=>cancelSectionRename(true);
$('renameSectionForm').onkeydown=event=>{if(event.key==='Escape'){event.preventDefault();cancelSectionRename(true)}};
$('libraryTitle').ondblclick=event=>{if(!event.sourceCapabilities?.firesTouchEvents)beginSectionRename()};
$('libraryTitle').onpointerdown=event=>{
  cancelTitleHold();
  if(!['touch','pen'].includes(event.pointerType)||!canRenameSection()||sectionRename||event.button!==0||event.isPrimary===false)return;
  const hold={pointerId:event.pointerId,x:event.clientX,y:event.clientY,section:librarySection};
  titleHold=hold;
  hold.timer=setTimeout(()=>{
    if(titleHold!==hold)return;
    titleHold=null;
    if(canRenameSection()&&librarySection===hold.section)beginSectionRename();
  },650);
};
$('libraryTitle').onpointerleave=cancelTitleHold;
$('libraryTitle').oncontextmenu=event=>{if(titleHold||sectionRename)event.preventDefault()};
window.addEventListener('pointerdown',event=>{if(titleHold&&event.pointerId!==titleHold.pointerId)cancelTitleHold()},true);
window.addEventListener('pointermove',event=>{if(titleHold&&event.pointerId===titleHold.pointerId&&Math.hypot(event.clientX-titleHold.x,event.clientY-titleHold.y)>10)cancelTitleHold()},{passive:true});
window.addEventListener('pointerup',cancelTitleHold,true);
window.addEventListener('pointercancel',cancelTitleHold,true);
window.addEventListener('scroll',cancelTitleHold,true);
window.addEventListener('blur',cancelTitleHold);
function matchesSearch(p,q){return (p.it+' '+p.ru+' '+p.transcription+' '+p.cat+' '+folderLabel(p.folder)).toLocaleLowerCase().includes(q)}
function renderLibrary(){
  renderFolderControls();
  const list=$('phraseList');list.replaceChildren();
  const q=$('search').value.toLocaleLowerCase().trim();
  const overview=librarySection===null;
  $('libraryTitle').textContent=studySession?folderLabel(practiceFolder):overview?'Разделы':folderLabel(librarySection);
  updateReviewPlacement();
  $('sectionContent').classList.toggle('hidden',studySession);
  $('backToSections').classList.toggle('hidden',overview&&!studySession);
  $('backToSections').textContent=studySession&&librarySection!==null?'← К фразам раздела':'← К разделам';
  syncSectionRenameUI();
  $('sectionIntro').classList.toggle('hidden',!overview);
  if(overview){
    const sections=new Map();
    for(const p of phrases){if(!sections.has(p.folder))sections.set(p.folder,[]);sections.get(p.folder).push(p)}
    const found=[...sections].filter(([,items])=>items.some(p=>matchesSearch(p,q)))
      .sort(([a],[b])=>a===''?1:b===''?-1:a.localeCompare(b,'ru',{numeric:true}));
    $('phraseCount').textContent='Разделов: '+found.length;
    if(!found.length){list.append(node('div','empty',phrases.length?'Разделов с такими фразами не найдено':'Добавьте первую фразу — она появится в своём разделе.'));return}
    for(const [section,items] of found){
      const card=node('button','card section-card');card.type='button';
      card.append(node('span','section-title',folderLabel(section)));
      const due=items.filter(p=>p.due<=Date.now()).length;
      card.append(node('span','sub','Фраз: '+items.length+(due?' · к повторению: '+due:'')));
      card.onclick=()=>selectFolder('folder:'+section);list.append(card);
    }
    return;
  }
  const sectionPhrases=phrases.filter(p=>inFolder(p,librarySection));
  const found=sectionPhrases.filter(p=>matchesSearch(p,q));
  $('phraseCount').textContent='Фраз: '+sectionPhrases.length;
  if(!found.length){list.append(node('div','empty','Фраз не найдено'));return}
  for(const p of found){
    const card=node('article','card'),top=node('div','row');
    top.append(node('span','pill',p.cat),node('span','sub',dueLabel(p)));
    card.append(top,node('div','italian',p.it));
    if(p.transcription)card.append(node('div','transcription',p.transcription));
    card.append(node('div','translation',p.ru));
    const actions=node('div','actions'),play=node('button','','🔊 Слушать'),edit=node('button','secondary','Изменить'),del=node('button','danger','Удалить');
    play.onclick=()=>speak(p.it);
    edit.onclick=()=>editPhrase(p);
    del.onclick=()=>{if(confirm('Удалить фразу?')){phrases=phrases.filter(x=>x.id!==p.id);save();renderLibrary();resetReview()}};
    actions.append(play,edit,del);card.append(actions);list.append(card);
  }
}
function dueList(){let now=Date.now();return phrases.filter(p=>p.due<=now).sort((a,b)=>a.due-b.due).map(p=>p.id)}
function inlineReviewVisible(){return !studySession&&!practiceOnly&&librarySection===null&&!!current()}
function updateReviewPlacement(){
  const review=$('review'),visible=studySession||inlineReviewVisible();
  const wasVisible=!review.classList.contains('hidden');
  review.classList.toggle('hidden',!visible);
  if(wasVisible!==visible&&typeof updateReviewActivity==='function')updateReviewActivity();
}
function practiceWeight(p){return p.lastGrade===0?8:p.lastGrade===1?4:p.lastGrade===2?2:1}
function pickPractice(previous){
  let entries=[...practicePool];
  if(entries.length>1)entries=entries.filter(([id])=>id!==previous);
  const pending=entries.filter(([id])=>practiceReturns.has(id))
    .sort(([a],[b])=>practiceReturns.get(a)-practiceReturns.get(b));
  const ready=pending.filter(([id])=>practiceReturns.get(id)<=practiceStep);
  let id=ready[0]?.[0];
  if(!id){
    const unseen=entries.filter(([id])=>!practiceReturns.has(id));
    if(unseen.length){
      let choice=Math.random()*unseen.reduce((sum,[,weight])=>sum+weight,0);
      id=unseen.find(([,weight])=>(choice-=weight)<0)?.[0];
    }else id=pending[0]?.[0];
  }
  reviewIds=id?[id]:[];reviewIndex=0;
}
function resetReview(){retryReviewId=null;practiceStep=0;practiceReturns.clear();if(practiceOnly){practiceFolder=selectedFolder;practicePool=new Map(practicePhrases().map(p=>[p.id,practiceWeight(p)]));practiceTotal=practicePool.size;practiceDone=0;pickPractice()}else{reviewIds=dueList();reviewIndex=0}showReview()}

function current(){return phrases.find(p=>p.id===reviewIds[reviewIndex])}
function reviewIsActive(){return activeTab==='library'&&(studySession||inlineReviewVisible())&&document.visibilityState==='visible'}
function refreshReviewQueue(){
  if(practiceOnly)return;
  const previous=current()?.id,due=dueList(),dueSet=new Set(due);
  const previousQueue=reviewIds.slice(reviewIndex);
  if(!previous){reviewIds=[];reviewIndex=0}
  const remaining=reviewIds.slice(reviewIndex).filter(id=>dueSet.has(id)||(id===retryReviewId&&phrases.some(p=>p.id===id)));
  const queued=new Set(remaining);
  for(const id of due)if(!queued.has(id)){remaining.push(id);queued.add(id)}
  reviewIds=[...reviewIds.slice(0,reviewIndex),...remaining];
  if(previous!==current()?.id)showReview();
  else if(current())$('reviewPosition').textContent=(reviewIndex+1)+' / '+reviewIds.length;
  if(remaining.length!==previousQueue.length||remaining.some((id,index)=>id!==previousQueue[index]))renderLibrary();
  else updateReviewPlacement();
}

function showReview(){
  $('practiceAny').classList.toggle('hidden',!practiceOnly);
  const p=current();updateReviewPlacement();
  if(!p){
    $('emptyTitle').textContent=practiceOnly?(practiceTotal?'Тренировка завершена! 🎉':'Нет фраз для тренировки'):'На сегодня всё! 🎉';
    let hint='Следующие повторения появятся здесь, когда придёт время.';
    if(practiceOnly){
      if(!practiceTotal)hint=practiceFolder===null?'Добавьте фразы или выберите конкретный раздел, чтобы повторить уже выученные.':'В разделе «'+folderLabel(practiceFolder)+'» пока нет фраз.';
      else hint=practiceFolder===null?'Все фразы этой сессии отмечены как «Легко». Устойчиво выученные фразы пропущены.':'Все '+practiceTotal+' фраз раздела «'+folderLabel(practiceFolder)+'» отмечены как «Легко».';
    }
    $('emptyHint').textContent=hint;
    $('reviewCard').classList.add('hidden');$('reviewEmpty').classList.remove('hidden');return;
  }
  $('reviewCard').classList.remove('hidden');$('reviewEmpty').classList.add('hidden');
  $('reviewStatus').textContent=practiceOnly?'Тренировка · '+folderLabel(practiceFolder):(p.id===retryReviewId?'Закрепление':p.reps?'Повторение':'Новая фраза');
  $('reviewPosition').textContent=practiceOnly?'Легко: '+practiceDone+' / '+practiceTotal:(reviewIndex+1)+' / '+reviewIds.length;
  $('question').textContent=p.ru;$('answerText').textContent=p.it;
  $('answerTranscription').textContent=p.transcription;$('answerTranscription').classList.toggle('hidden',!p.transcription);
  $('answer').classList.add('hidden');$('showAnswer').classList.remove('hidden');
}
function schedule(p,grade){p.lastGrade=grade;p.easyStreak=grade===3?p.easyStreak+1:0;let now=Date.now();if(grade===0){p.reps=0;p.interval=0;p.lapses++;p.ease=Math.max(1.3,p.ease-.2);p.due=now+MIN;return}if(grade===1){p.reps=Math.max(0,p.reps-1);p.interval=0;p.ease=Math.max(1.3,p.ease-.15);p.due=now+10*MIN;return}let previous=p.interval;p.reps++;if(previous<1){p.interval=grade===3?3:1}else if(previous<3){p.interval=grade===3?7:3}else{p.interval=Math.max(previous+1,Math.round(previous*p.ease*(grade===3?1.3:1)))}p.ease=Math.max(1.3,p.ease+(grade===3?.12:0));p.due=now+p.interval*DAY}
function grade(g){
  const p=current();if(!p)return;
  if(!practiceOnly){
    schedule(p,g);save();
    if(g===0)retryReviewId=p.id;
    else{retryReviewId=null;reviewIndex++}
    refreshReviewQueue();
  }else{
    practiceStep++;
    if(g===3){practicePool.delete(p.id);practiceReturns.delete(p.id);practiceDone++}
    else{
      practicePool.set(p.id,[8,4,2][g]);
      practiceReturns.delete(p.id);
      const occupied=new Set(practiceReturns.values());
      const min=g===1?2:g===2?6:0,max=g===1?4:g===2?10:0;
      const available=Array.from({length:max-min+1},(_,i)=>practiceStep+min+i).filter(step=>!occupied.has(step));
      let slot=available[Math.floor(Math.random()*available.length)]??practiceStep+min;
      while(occupied.has(slot))slot++;
      practiceReturns.set(p.id,slot);
    }
    if(g===0){reviewIds=[p.id];reviewIndex=0}
    else pickPractice(p.id);
  }
  showReview();renderLibrary();refreshNavigationState();
}
$('showAnswer').onclick=()=>{$('answer').classList.remove('hidden');$('showAnswer').classList.add('hidden');refreshNavigationState()};$('playAnswer').onclick=()=>{let p=current();if(p)speak(p.it)};$('again').onclick=()=>grade(0);$('hard').onclick=()=>grade(1);$('good').onclick=()=>grade(2);$('easy').onclick=()=>grade(3);
function showTab(tab){
  activeTab=tab;cancelSectionRename();
  for(const id of ['library','texts','manage'])$(id).classList.toggle('hidden',id!==tab);
  document.querySelectorAll('[data-tab]').forEach(button=>button.classList.toggle('active',button.dataset.tab===tab));
}
function startStudy(practice){
  showTab('library');studySession=practice;practiceOnly=practice;
  if(!practice)librarySection=null;
  resetReview();renderLibrary();
  if(typeof updateReviewActivity==='function')updateReviewActivity();
  $('libraryTitle').scrollIntoView?.({behavior:'smooth',block:'start'});
}
function stopStudy(){
  studySession=false;practiceOnly=false;resetReview();renderLibrary();
  if(typeof updateReviewActivity==='function')updateReviewActivity();
}
$('practiceAny').onclick=()=>startStudy(true);$('search').oninput=renderLibrary;
$('backToSections').onclick=()=>{if(studySession)stopStudy();else{librarySection=null;renderLibrary()}};
$('trainSection').onclick=()=>{if(librarySection===null)return;selectedFolder=librarySection;startStudy(true)};
function removeCurrentSection(){
  if(librarySection===null||studySession)return;
  const section=librarySection;
  const count=phrases.filter(p=>p.folder===section).length;
  if(count&&!confirm('Удалить раздел «'+folderLabel(section)+'»?\n\nВ разделе фраз: '+count+'. Все они будут удалены вместе с прогрессом изучения. Это действие нельзя отменить.'))return;
  const previous=phrases;
  phrases=phrases.filter(p=>p.folder!==section);
  if(!save()){phrases=previous;return}
  librarySection=null;practiceFolder=null;studySession=false;practiceOnly=false;
  practicePool.clear();practiceTotal=0;practiceDone=0;
  if(selectedFolder===section){
    selectedFolder=null;
    try{localStorage.setItem('italiano_folder_selection','null')}catch{}
  }
  if(editingId!==null&&!phrases.some(p=>p.id===editingId))resetPhraseForm();
  else if(editingId===null&&normalizeFolder($('newFolder').value)===section)$('newFolder').value='';
  $('search').value='';
  resetReview();renderLibrary();toast('Раздел удалён');
  if(typeof updateReviewActivity==='function')updateReviewActivity();
}
$('deleteSection').onclick=removeCurrentSection;
document.querySelectorAll('[data-tab]').forEach(btn=>btn.onclick=()=>{
  showTab(btn.dataset.tab);
  if(btn.dataset.tab==='library'){studySession=false;practiceOnly=false;librarySection=null;resetReview();renderLibrary()}
  if(typeof updateReviewActivity==='function')updateReviewActivity();
});
function resetPhraseForm(){
  closeFolderMenu();
  editingId=null;$('addForm').reset();$('newCat').value='Мои фразы';$('newFolder').value=selectedFolder||'';
  $('phraseFormTitle').textContent='Добавить фразу';$('savePhrase').textContent='Добавить';$('cancelEdit').classList.add('hidden');
}
function editPhrase(p){
  editingId=p.id;
  $('newIt').value=p.it;$('newRu').value=p.ru;$('newTranscription').value=p.transcription;$('newCat').value=p.cat;$('newFolder').value=p.folder;
  $('phraseFormTitle').textContent='Изменить фразу';$('savePhrase').textContent='Сохранить изменения';$('cancelEdit').classList.remove('hidden');
  document.querySelector('[data-tab="manage"]').click();
  $('addForm').scrollIntoView?.({behavior:'smooth',block:'start'});
}
$('cancelEdit').onclick=resetPhraseForm;
$('addForm').onsubmit=e=>{
  e.preventDefault();
  const it=$('newIt').value.trim(),ru=$('newRu').value.trim(),transcription=$('newTranscription').value.trim(),cat=$('newCat').value.trim()||'Мои фразы';
  if(!it||!ru)return;
  const folder=normalizeFolder($('newFolder').value);
  const editing=editingId!==null;
  if(editing){
    const p=phrases.find(p=>p.id===editingId);
    if(!p){resetPhraseForm();toast('Эта фраза уже удалена');return}
    Object.assign(p,{it,ru,transcription,cat,folder});
  }else phrases.push(normalize({it,ru,transcription,cat,folder}));
  save();renderLibrary();resetPhraseForm();if(!editing)$('newFolder').value=folder;resetReview();toast(editing?'Фраза изменена':'Фраза добавлена');
};
$('export').onclick=()=>{let blob=new Blob([JSON.stringify({version:5,phrases,texts:window.italianoTexts?.exportRecords()||[]},null,2)],{type:'application/json'}),url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download='il-mio-italiano-backup.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),3000)};
$('import').onclick=()=>$('file').click();
$('file').onchange=async event=>{
  const file=event.target.files[0];if(!file)return;
  try{
    const obj=JSON.parse(await file.text()),items=Array.isArray(obj)?obj:obj.phrases;
    if(!Array.isArray(items)||items.length>10000||!items.every(p=>p&&typeof p.it==='string'&&typeof p.ru==='string'&&p.it.length<=2000&&p.ru.length<=2000&&(p.transcription===undefined||(typeof p.transcription==='string'&&p.transcription.length<=2000))&&(p.folder===undefined||(typeof p.folder==='string'&&p.folder.length<=60))))throw Error('Неверный формат фраз');
    if(obj.texts!==undefined){
      if(!Array.isArray(obj.texts))throw Error('Неверный список текстов');
      if(!window.italianoTexts&&obj.texts.length)throw Error('Библиотека текстов ещё загружается. Повторите импорт.');
      window.italianoTexts?.validateImport(obj.texts);
    }
    if(!confirm('Заменить текущий словарь'+(obj.texts!==undefined?' и тексты':'')+' из резервной копии?'))return;
    const oldPhrases=phrases,oldTexts=window.italianoTexts?.exportRecords(),next=items.map(normalize);
    try{
      // Write both collections before updating the live UI or reminder schedule.
      localStorage.setItem(KEY,JSON.stringify(next));
      if(obj.texts!==undefined)window.italianoTexts?.importRecords(obj.texts);
    }catch(error){
      localStorage.setItem(KEY,JSON.stringify(oldPhrases));
      if(oldTexts&&obj.texts!==undefined)window.italianoTexts?.importRecords(oldTexts);
      throw error;
    }
    phrases=next;resetPhraseForm();syncReminders();renderLibrary();resetReview();if(typeof history!=='undefined')syncNavigation(captureNavigation());toast('Импорт завершён');
  }catch(error){toast('Импорт не выполнен. '+(error.message||'Проверьте формат и свободное место.'))}
  finally{event.target.value=''}
};
$('speechRate').value=localStorage.getItem('italiano_rate')||'.85';$('speechRate').onchange=e=>localStorage.setItem('italiano_rate',e.target.value);
window.addEventListener('beforeinstallprompt',e=>{e.preventDefault();installPrompt=e;$('install').classList.remove('hidden')});$('install').onclick=async()=>{if(!installPrompt)return;installPrompt.prompt();await installPrompt.userChoice;installPrompt=null;$('install').classList.add('hidden')};
renderLibrary();resetReview();$('newFolder').value=selectedFolder||'';

setInterval(refreshReviewQueue,5000);
document.addEventListener('visibilitychange',()=>{cancelTitleHold();if(document.visibilityState==='visible')refreshReviewQueue()});
window.addEventListener('focus',refreshReviewQueue);
function openReview(){if(activeTab==='library'&&librarySection===null&&!studySession&&!practiceOnly){refreshReviewQueue();if(typeof updateReviewActivity==='function')updateReviewActivity()}else startStudy(false)}
navigator.serviceWorker?.addEventListener('message',e=>{if(e.data?.type==='OPEN_REVIEW')openReview();if(e.data?.type==='REVIEW_DUE'){refreshReviewQueue();if(typeof updateReviewActivity==='function')updateReviewActivity()}});
// Keep browser/Android Back in sync with the screens inside the installed app.
let navigating=false,pendingNavigation=null,restoringNavigation=false;
const formFields=['newIt','newRu','newTranscription','newCat','newFolder'];
function navigationView(){return {tab:activeTab,section:activeTab==='library'?librarySection:null,study:activeTab==='library'&&studySession,edit:activeTab==='manage'?editingId:null,text:activeTab==='texts'?(window.italianoTexts?.currentId??null):null}}
function captureNavigation(){
  return {mioNavigation:1,view:navigationView(),selectedFolder,practiceFolder,practiceOnly,
    reviewIds:[...reviewIds],reviewIndex,practicePool:[...practicePool],practiceReturns:[...practiceReturns],practiceStep,practiceTotal,practiceDone,
    textDraft:activeTab==='texts'?(window.italianoTexts?.draft||null):null,textPage:window.italianoTexts?.currentPage||0,search:$('search').value,form:formFields.map(id=>$(id).value),answer:!$('answer').classList.contains('hidden'),scroll:window.scrollY||0};
}
function hierarchyStates(current){
  const root={...current,view:{tab:'library',section:null,study:false,edit:null,text:null},
    practiceOnly:false,practiceFolder:null,reviewIds:dueList(),reviewIndex:0,practicePool:[],practiceReturns:[],practiceStep:0,practiceTotal:0,practiceDone:0,answer:false,textDraft:null,textPage:0,scroll:0};
  if(current.view.edit!==null)root.form=['','','','Мои фразы',current.selectedFolder||''];
  const states=[root],view=current.view;
  function section(folder){
    if(folder!==null&&phrases.some(p=>p.folder===folder))states.push({...root,selectedFolder:folder,view:{...root.view,section:folder}});
  }
  if(view.tab==='library'){
    section(view.section);
    if(view.study)states.push(current);
    else if(states.length>1)states[states.length-1]=current;
    else states[0]=current;
  }else if(view.tab==='texts'){
    states.push({...root,view:{...root.view,tab:'texts'}});
    if(view.text!==null)states.push(current);else states[states.length-1]=current;
  }else if(view.tab==='manage'){
    if(view.edit!==null)section(phrases.find(p=>p.id===view.edit)?.folder??null);
    states.push(current);
  }
  return states;
}
function writeHierarchy(current){
  hierarchyStates(current).forEach((state,depth)=>{
    const entry={...state,mioHierarchy:1,mioDepth:depth};
    if(depth===0)history.replaceState(entry,'');else history.pushState(entry,'');
  });
}
function syncNavigation(current){
  if(pendingNavigation){pendingNavigation=current;return}
  const depth=history.state?.mioHierarchy===1?history.state.mioDepth:0;
  if(depth>0){pendingNavigation=current;history.go(-depth)}else writeHierarchy(current);
}
function refreshNavigationState(){
  if(navigating||restoringNavigation||typeof history==='undefined')return;
  if(pendingNavigation){pendingNavigation=captureNavigation();return}
  if(typeof history!=='undefined'&&!navigating&&!pendingNavigation&&history.state?.mioHierarchy===1)
    history.replaceState({...captureNavigation(),mioHierarchy:1,mioDepth:history.state.mioDepth},'');
}
function navigate(action,skipTextGuard=false){
  if(navigating)return action();
  if(!skipTextGuard&&activeTab==='texts'&&window.italianoTexts?.beforeLeave&&!window.italianoTexts.beforeLeave(()=>navigate(action,true)))return;
  navigating=true;
  try{action();if(typeof history!=='undefined')syncNavigation(captureNavigation())}
  finally{navigating=false}
}
function backToParent(fallback,skipTextGuard=false){
  if(!skipTextGuard&&activeTab==='texts'&&window.italianoTexts?.beforeLeave&&!window.italianoTexts.beforeLeave(()=>backToParent(fallback,true)))return;
  if(activeTab==='texts'&&window.italianoTexts?.currentId===null&&history.state?.view.text){navigate(fallback,true);return}
  if(typeof history!=='undefined'&&!pendingNavigation&&history.state?.mioHierarchy===1&&history.state.mioDepth>0)history.back();
  else navigate(fallback);
}
function restoreNavigation(state){
  if(!state?.mioNavigation)return;
  restoringNavigation=true;
  try{
  closeFolderMenu();cancelSectionRename();
  activeTab=state.view.tab;librarySection=state.view.section;selectedFolder=state.selectedFolder;
  studySession=state.view.study;practiceOnly=state.practiceOnly;practiceFolder=state.practiceFolder;
  reviewIds=state.reviewIds.filter(id=>phrases.some(p=>p.id===id));reviewIndex=Math.min(state.reviewIndex,reviewIds.length);
  practicePool=new Map(state.practicePool.filter(([id])=>phrases.some(p=>p.id===id)));
  practiceReturns=new Map(state.practiceReturns);practiceStep=state.practiceStep;practiceTotal=state.practiceTotal;practiceDone=state.practiceDone;
  editingId=state.view.edit;
  if(editingId!==null&&!phrases.some(p=>p.id===editingId))editingId=null;
  $('phraseFormTitle').textContent=editingId===null?'Добавить фразу':'Изменить фразу';
  $('savePhrase').textContent=editingId===null?'Добавить':'Сохранить изменения';
  $('cancelEdit').classList.toggle('hidden',editingId===null);
  formFields.forEach((id,index)=>$(id).value=state.form[index]);$('search').value=state.search;
  showTab(activeTab);window.italianoTexts?.restore(state.view.text??null,state.textPage||0,state.textDraft);renderLibrary();
  if(!practiceOnly)refreshReviewQueue();
  showReview();
  if(state.answer&&current()?.id===state.reviewIds[state.reviewIndex])$('showAnswer').onclick();
  if(typeof updateReviewActivity==='function')updateReviewActivity();
  window.scrollTo?.(0,state.scroll);
  }finally{restoringNavigation=false}
}
const savedNavigation=typeof history!=='undefined'&&history.state?.mioHierarchy===1?history.state:null;
if(typeof history!=='undefined'){
  history.scrollRestoration='manual';
  for(const name of ['selectFolder','startStudy','stopStudy','editPhrase']){
    const original={selectFolder,startStudy,stopStudy,editPhrase}[name];
    const wrapped=(...args)=>navigate(()=>original(...args));
    if(name==='selectFolder')selectFolder=wrapped;
    if(name==='startStudy')startStudy=wrapped;
    if(name==='stopStudy')stopStudy=wrapped;
    if(name==='editPhrase')editPhrase=wrapped;
  }
  document.querySelectorAll('[data-tab]').forEach(button=>{
    const action=button.onclick;button.onclick=()=>navigate(action,button.dataset.tab==='texts'&&activeTab==='texts');
  });
  for(const id of ['addForm','renameSectionForm']){
    const submit=$(id).onsubmit;$(id).onsubmit=event=>navigate(()=>submit(event));
  }
  const deleteSection=$('deleteSection').onclick;$('deleteSection').onclick=()=>navigate(deleteSection);
  const parentAction=$('backToSections').onclick;
  $('backToSections').onclick=()=>backToParent(parentAction);
  const cancelEdit=$('cancelEdit').onclick;
  $('cancelEdit').onclick=()=>{if(editingId!==null)backToParent(cancelEdit);else navigate(cancelEdit)};
  window.addEventListener('popstate',event=>{
    if(pendingNavigation){const target=pendingNavigation;pendingNavigation=null;writeHierarchy(target);return}
    if(event.state?.mioHierarchy===1){
      if(activeTab==='texts'&&window.italianoTexts?.hasPending){
        const previous={...captureNavigation(),mioHierarchy:1,mioDepth:(event.state.mioDepth||0)+1};
        const target=event.state,proceed=()=>navigate(()=>restoreNavigation(target),true);
        if(!window.italianoTexts.beforeLeave(proceed)){history.pushState(previous,'');return}
        proceed();return;
      }
      restoreNavigation(event.state);
    }
    // Skip entries left by the older chronological navigation after an update.
    else if(event.state?.mioNavigation)history.back();
  });
  if(savedNavigation)restoreNavigation(savedNavigation);else writeHierarchy(captureNavigation());
  document.addEventListener('input',refreshNavigationState);
  document.addEventListener('change',refreshNavigationState);
  window.addEventListener('pagehide',refreshNavigationState);
  document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='hidden')refreshNavigationState()});
}

if(location.hash==='#review'&&!savedNavigation)openReview();
