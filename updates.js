'use strict';
const APP_VERSION='italiano-pwa-v25';
$('appVersion').textContent='Версия приложения: '+APP_VERSION.replace('italiano-pwa-','');
let updateRegistration=null,lastUpdateCheck=0;
const updateStatus=message=>$('appUpdateStatus').textContent=message;
async function inspectAppVersion(){
  const controller=navigator.serviceWorker?.controller;if(!controller)return;
  const version=await new Promise(resolve=>{
    const channel=new MessageChannel(),timer=setTimeout(()=>{channel.port1.close();resolve(null)},2000);
    channel.port1.onmessage=event=>{clearTimeout(timer);channel.port1.close();resolve(event.data?.version)};
    controller.postMessage({type:'APP_VERSION'},[channel.port2]);
  });
  if(Number(version?.match(/v(\d+)$/)?.[1])>Number(APP_VERSION.match(/v(\d+)$/)[1])){
    $('appUpdateNotice').classList.remove('hidden');updateStatus('Обновление готово. Нажмите «Обновить приложение».');
  }
}
async function checkAppUpdate(manual=false){
  if(!('serviceWorker'in navigator)||!location.protocol.startsWith('http')){updateStatus('Обновление доступно при открытии приложения по HTTPS.');return}
  if(!manual&&Date.now()-lastUpdateCheck<60000)return;
  lastUpdateCheck=Date.now();if(manual)updateStatus('Проверяем обновления…');
  try{
    updateRegistration??=navigator.serviceWorker.register('./sw.js',{updateViaCache:'none'});
    const registration=await updateRegistration;await registration.update();await inspectAppVersion();
    if(manual&&$('appUpdateNotice').classList.contains('hidden'))updateStatus('Проверка выполнена. Если новая версия ещё устанавливается, кнопка обновления появится после загрузки.');
  }catch{updateRegistration=null;if(manual)updateStatus('Не удалось проверить обновления. Проверьте интернет и попробуйте ещё раз.')}
}
$('checkAppUpdate').onclick=()=>checkAppUpdate(true);
$('applyAppUpdate').onclick=()=>{
  const apply=()=>{refreshNavigationState();location.reload()};
  if(activeTab==='texts'&&window.italianoTexts?.beforeLeave&&!window.italianoTexts.beforeLeave(apply))return;
  apply();
};
navigator.serviceWorker?.addEventListener('controllerchange',()=>{inspectAppVersion().catch(()=>{})});
window.addEventListener('load',()=>checkAppUpdate());
window.addEventListener('focus',()=>checkAppUpdate());
document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible')checkAppUpdate()});
