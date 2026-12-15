(()=>{
 const el=id=>document.getElementById(id);
 const notice=el('connection'), install=el('install-app');
 function offline(){notice.hidden=false;notice.textContent='正在使用已儲存的資料，比分與傷兵可能已變動。連線後請重新整理。';}
 window.addEventListener('offline',offline);
 if(!navigator.onLine)offline();
 window.addEventListener('online',()=>{notice.hidden=false;notice.textContent='已恢復連線，請重新整理以取得最新資料。';});
 if(window.Capacitor?.isNativePlatform()){install.hidden=true;return;}
 if(matchMedia('(display-mode: standalone)').matches||navigator.standalone)install.hidden=true;
 let prompt;
 window.addEventListener('beforeinstallprompt',e=>{e.preventDefault();prompt=e;});
 window.addEventListener('appinstalled',()=>install.hidden=true);
 install.onclick=async()=>{
  if(prompt){const event=prompt;prompt=null;await event.prompt();return;}
  el('install-guide').hidden=!el('install-guide').hidden;
 };
 if('serviceWorker' in navigator){
  navigator.serviceWorker.addEventListener('message',e=>{if(e.data==='snapshot')offline();});
  navigator.serviceWorker.register('./sw.js',{updateViaCache:'none'}).then(()=>{
   navigator.serviceWorker.ready.then(()=>el('cache-state').textContent='離線資料已備妥');
  }).catch(()=>el('cache-state').textContent='離線功能無法啟用');
 }
})();
