// Keep executable files bundled. Only the basketball data comes from Pages.
window.clubNotifications=capacitorExports.registerPlugin('LocalNotifications');
(()=>{
 const original=window.fetch.bind(window);
 const base='https://oylanbp.github.io/nba-analytics-pro/';
 window.fetch=async(input,options={})=>{
  if(typeof input!=='string'||!/^([.][/])?data[/][a-z_/]+[.]json([?].*)?$/.test(input))return original(input,options);
  const path=input.replace(/^\.\//,'').split('?')[0],url=base+path;
  try{
   const response=await original(url,{...options,cache:'no-store',signal:AbortSignal.timeout(9000)});
   if(!response.ok)throw Error();
   await response.clone().json();
   try{await (await caches.open('club-native-data')).put(url,response.clone());}catch{}
   return response;
  }catch{
   const note=document.getElementById('connection');
   note.hidden=false;note.textContent='網路資料暫時無法取得，正在使用裝置上的舊資料，請連線後重新整理。';
   try{const copy=await (await caches.open('club-native-data')).match(url);if(copy)return copy;}catch{}
   return original(path);
  }
 };
 const refresh=document.getElementById('install-app');
 const button=document.createElement('button');
 button.className='action';button.textContent='同步';button.onclick=()=>location.reload();
 refresh.after(button);
})();
