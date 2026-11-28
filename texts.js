import {buildReadingPages} from './text-pagination.js';
import {splitText,validateAnalysis,validateTexts} from './text-core.js';
const TEXTS_KEY='italiano_texts_v1';
let records=[],currentId=null,running=null,loadError=false;
try{records=validateTexts(JSON.parse(localStorage.getItem(TEXTS_KEY)||'[]'))}catch{loadError=true}
const textPages=new Map();
const currentText=()=>records.find(r=>r.id===currentId);
function status(message){$('textStatus').textContent=message}
function persist(){
  if(loadError){status('Не удалось прочитать сохранённые тексты. Исходные данные оставлены в браузере. Сначала сохраните резервную копию.');return false}
  try{localStorage.setItem(TEXTS_KEY,JSON.stringify(records));return true}catch{status('Не удалось сохранить: возможно, заполнено хранилище устройства. Экспортируйте резервную копию, прежде чем закрывать страницу.');return false}
}
function saveFields(){
  const record=currentText();if(!record)return false;
  record.title=$('textTitle').value.slice(0,200);record.source=$('textSource').value;record.direction=$('textDirection').value;record.updated=Date.now();
  const ok=persist();if(ok&&!running)status('Сохранено на устройстве.');return ok;
}
function renderList(){
  $('textList').replaceChildren();
  if(loadError){$('textList').append(node('p','hint','Не удалось прочитать библиотеку текстов. Данные не перезаписаны.'));return}
  if(!records.length)$('textList').append(node('p','empty','Сохраните текст с переводом и разбором, чтобы возвращаться к нему позже.'));
  for(const record of [...records].sort((a,b)=>b.updated-a.updated)){
    const card=node('button','card section-card');card.type='button';
    card.append(node('span','section-title',record.title||record.source.slice(0,65)||'Новый текст'));
    const complete=record.analyzedSource===record.source&&record.analyzedDirection===record.direction&&record.parts.length===splitText(record.source).length&&record.parts.length>0;
    card.append(node('span','sub',(record.direction==='ru-it'?'Русский → Итальянский':'Итальянский → Русский')+' · '+(complete?'Разбор сохранён':record.parts.length?'Сохранено частей: '+record.parts.length:'Черновик')));
    card.onclick=()=>openText(record.id);$('textList').append(card);
  }
}
function resultBlock(title,body){
  const section=node('div','text-block'),text=node('p','text-prose text-page-translation',body);
  text.tabIndex=0;text.setAttribute('role','region');text.setAttribute('aria-label',title);
  section.append(node('h3','',title),text);return section;
}
const readingPageCache=new Map();
function pageCard(page){
  const card=node('article','card text-result');
  card.append(node('h2','','Перевод и разбор'));
  const pager=node('div','text-pager'),previous=node('button','neutral','←'),next=node('button','neutral','→');
  previous.type=next.type='button';previous.id='textPreviousPage';next.id='textNextPage';
  previous.setAttribute('aria-label','Предыдущая страница');next.setAttribute('aria-label','Следующая страница');
  const position=node('span','sub','Страница 1 из 999');position.id='textPagePosition';position.tabIndex=-1;position.setAttribute('aria-live','polite');
  pager.append(previous,position,next);card.append(pager);
  const title=page.translationOnly?'Перевод на русский':currentText().analyzedDirection==='it-ru'?'Итальянский текст':'Перевод на итальянский';
  card.append(resultBlock(title,page.text));
  if(page.italian){const listen=node('button','secondary','🔊 Слушать');listen.type='button';listen.onclick=()=>speak(page.italian);card.append(listen)}
  if(page.rules.length){
    card.append(node('h3','',page.continuation?'Разбор · продолжение':'Грамматика и исправления'));
    const analysis=node('div','text-page-analysis');
    for(const rule of page.rules){
      const item=node('div','text-rule');item.append(node('strong','',rule.title+(rule.general?' · общий разбор':'')+(rule.continued?' · продолжение':'')));
      if(rule.fragment)item.append(node('p','text-prose',rule.fragment));
      if(rule.explanation)item.append(node('p','translation',rule.explanation));
      analysis.append(item);
    }
    card.append(analysis);
  }
  return card;
}
function readingPages(record,list){
  const width=list.getBoundingClientRect().width||Math.min(688,window.innerWidth-32);
  const height=Math.max(240,window.innerHeight-(document.querySelector('nav')?.getBoundingClientRect().height||64)-32);
  const key=[width,height,getComputedStyle(list).fontSize].join(':');
  const cached=readingPageCache.get(record.id);
  if(cached&&cached.key===key&&cached.parts===record.parts&&cached.count===record.parts.length)return cached.pages;
  const measure=node('div','text-pagination-measure');measure.style.width=width+'px';measure.setAttribute('aria-hidden','true');document.body.append(measure);
  function fits(text,rules,translationOnly=false){
    const card=pageCard({text,italian:translationOnly?'':text,rules,translationOnly});measure.replaceChildren(card);
    return card.getBoundingClientRect().height<=height;
  }
  try{
    const pages=buildReadingPages(record,(text,translationOnly)=>{
      const card=pageCard({text,italian:translationOnly?'':text,rules:[],translationOnly});measure.replaceChildren(card);
      // Reserve room for an explanation on Italian pages.
      return card.getBoundingClientRect().height<=height-(translationOnly?0:Math.min(200,height*.32));
    },(text,rules)=>fits(text,rules));
    readingPageCache.set(record.id,{key,parts:record.parts,count:record.parts.length,pages});return pages;
  }finally{measure.remove()}
}
function renderResults(){
  const record=currentText(),list=$('textResults');list.replaceChildren();if(!record||!record.parts.length)return;
  const stale=record.source!==record.analyzedSource||record.direction!==record.analyzedDirection;
  if(stale)list.append(node('p','hint','Текст или направление изменены. Ниже показан предыдущий разбор. Нажмите «Перевести и разобрать», чтобы обновить его.'));
  const pages=readingPages(record,list),index=Math.max(0,Math.min(textPages.get(record.id)||0,pages.length-1));
  textPages.set(record.id,index);
  const card=pageCard(pages[index]);list.append(card);
  const previous=$('textPreviousPage'),next=$('textNextPage'),position=$('textPagePosition');
  position.textContent='Страница '+(index+1)+' из '+pages.length;
  previous.disabled=index===0;next.disabled=index===pages.length-1;
  function turnPage(page,buttonId){
    textPages.set(record.id,page);renderResults();refreshNavigationState();
    const button=$(buttonId);(button.disabled?$('textPagePosition'):button).focus({preventScroll:true});
    $('textResults').scrollIntoView({block:'start'});
  }
  previous.onclick=()=>turnPage(index-1,'textPreviousPage');next.onclick=()=>turnPage(index+1,'textNextPage');
  if(record.parts.length<splitText(record.analyzedSource).length)list.append(node('p','hint','Показаны готовые страницы. Остальные появятся после обработки текста.'));
}
let pageResizeFrame;
window.addEventListener('resize',()=>{
  cancelAnimationFrame(pageResizeFrame);pageResizeFrame=requestAnimationFrame(()=>{if(activeTab==='texts'&&currentText()){renderResults();refreshNavigationState()}});
});
function updateControls(){
  const record=currentText(),busy=!!running;
  for(const id of ['textTitle','textSource','textDirection'])$(id).disabled=busy;
  $('analyzeText').disabled=busy||!record?.source.trim();$('stopTextAnalysis').classList.toggle('hidden',!busy);
  $('deleteText').disabled=busy;
  const canContinue=record&&record.source===record.analyzedSource&&record.direction===record.analyzedDirection&&record.parts.length>0&&record.parts.length<splitText(record.source).length;
  $('analyzeText').textContent=canContinue?'Продолжить разбор':'Перевести и разобрать';
}
function displayText(id,page){
  if(Number.isInteger(page)&&page>=0)textPages.set(id,page);
  currentId=records.some(r=>r.id===id)?id:null;
  $('textLibrary').classList.toggle('hidden',currentId!==null);$('textDetail').classList.toggle('hidden',currentId===null);
  if(currentId===null){renderList();return}
  const record=currentText();$('textTitle').value=record.title;$('textSource').value=record.source;$('textDirection').value=record.direction;
  status(running?'Разбор выполняется…':'Сохранено на устройстве.');renderResults();updateControls();
}
function transition(action){if(typeof history!=='undefined')navigate(action);else action()}
function openText(id){transition(()=>displayText(id));window.scrollTo(0,0)}
function newText(){
  if(loadError)return;
  transition(()=>{const record={id:crypto.randomUUID(),title:'',source:'',direction:'ru-it',analyzedDirection:'ru-it',analyzedSource:'',parts:[],updated:Date.now()};records.push(record);currentId=record.id;displayText(record.id);if(persist())status('Введите текст. Черновик сохранится автоматически.');});
  $('textSource').focus();
}
async function analyze(){
  if(running||!saveFields())return;
  const record=currentText();if(!record?.source.trim())return;
  const changed=record.source!==record.analyzedSource||record.direction!==record.analyzedDirection;
  if(record.parts.length&&(changed||record.parts.length===splitText(record.source).length)){
    if(!confirm(changed?'Заменить предыдущий разбор изменённым текстом?':'Разобрать текст заново? Это использует квоту ИИ. Сохранённый разбор уже доступен без интернета.'))return;
    record.parts=[];textPages.delete(record.id);
  }
  record.analyzedSource=record.source;record.analyzedDirection=record.direction;
  if(!persist())return;
  const chunks=splitText(record.source),job={id:record.id,controller:new AbortController()};running=job;updateControls();renderResults();
  try{
    for(let index=record.parts.length;index<chunks.length;index++){
      if(job.controller.signal.aborted)throw new DOMException('Stopped','AbortError');
      if(currentId===record.id)status('Перевод и разбор: часть '+(index+1)+' из '+chunks.length+'. Готовые части сохраняются автоматически.');
      const timeout=new AbortController(),timer=setTimeout(()=>timeout.abort(),120000);
      let response;
      try{response=await fetch(new URL('api/text-analysis',reminderBase()),{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+reminderToken()},body:JSON.stringify({text:chunks[index],direction:record.direction}),signal:AbortSignal.any([job.controller.signal,timeout.signal])})}finally{clearTimeout(timer)}
      const data=await response.json().catch(()=>({}));
      if(!response.ok)throw Error(data.error||(response.status===404?'Сервер ещё не обновлён для перевода текстов.':'Ошибка сервера: '+response.status));
      record.parts.push({source:chunks[index],result:validateAnalysis(data.result)});record.updated=Date.now();
      if(!persist())throw Error('Разбор получен, но не сохранён на устройстве. Экспортируйте резервную копию перед закрытием.');
      if(currentId===record.id)renderResults();
    }
    if(currentId===record.id)status('Готово. Текст, перевод и разбор сохранены на устройстве и доступны без интернета.');
  }catch(error){if(currentId===record.id)status(error.name==='AbortError'?'Обработка остановлена или истекло время ожидания. Готовые части сохранены. Можно продолжить.':error instanceof TypeError?'Нет связи с сервером. Готовые части сохранены. Проверьте интернет и продолжите разбор.':error.message||'Не удалось подключиться. Готовые части сохранены.')}
  finally{running=null;if(currentId!==null)updateControls();renderList()}
}
$('newText').onclick=newText;
$('textBack').onclick=()=>backToParent(()=>displayText(null));
$('saveText').onclick=()=>{if(saveFields())renderList()};
$('analyzeText').onclick=analyze;$('stopTextAnalysis').onclick=()=>running?.controller.abort();
$('deleteText').onclick=()=>{const record=currentText();if(!record||running||!confirm('Удалить текст вместе с переводом и разбором?'))return;const previous=records;records=records.filter(r=>r.id!==record.id);if(!persist()){records=previous;return}openText(null)};
for(const id of ['textTitle','textSource','textDirection'])$(id).oninput=()=>{saveFields();updateControls()};
$('textDirection').onchange=$('textDirection').oninput;
window.italianoTexts={get currentId(){return currentId},get currentPage(){return textPages.get(currentId)||0},restore:displayText,exportRecords:()=>records,validateImport(value){if(running)throw Error('Остановите разбор перед импортом');return validateTexts(value)},importRecords(value){if(running)throw Error('Остановите разбор перед импортом');const next=validateTexts(value);localStorage.setItem(TEXTS_KEY,JSON.stringify(next));records=next;readingPageCache.clear();textPages.clear();loadError=false;displayText(null)}};
// The module loads after app.js; restore the saved text once its library is ready.
if(typeof history!=='undefined'&&history.state?.mioHierarchy===1&&activeTab==='texts')restoreNavigation(history.state);
else displayText(null);
