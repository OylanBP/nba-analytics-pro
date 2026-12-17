const prefix='oylan-nba-', version=prefix+'6.0.1';
const shell=['./','index.html','analytics.js','analytics-ui.js','biographies.js','court.css','courtside.js','matchup.js','game-room.js','install.js','favorites.js','privacy.html','manifest.webmanifest','icons/180.png','icons/192.png','icons/512.png','icons/1024.png'];
const files=['games','standings','rosters','player_stats','biographies','player_stories','model/predictions','model/track','boxes'].map(k=>'data/'+k+'.json');
self.addEventListener('install',e=>e.waitUntil((async()=>{
 const cache=await caches.open(version);
 await cache.addAll([...shell,...files].map(p=>new Request(new URL(p,self.registration.scope),{cache:'reload'})));
 await self.skipWaiting();
})()));
self.addEventListener('activate',e=>e.waitUntil((async()=>{
 for(const name of await caches.keys())if(name.startsWith(prefix)&&name!==version)await caches.delete(name);
 await self.clients.claim();
})()));
self.addEventListener('fetch',e=>{
 const url=new URL(e.request.url), scope=self.registration.scope;
 if(e.request.method!=='GET'||!url.href.startsWith(scope))return;
 url.search='';url.hash='';
 const path=url.href.slice(scope.length)||'./';
 if(!files.includes(path)&&!shell.includes(path))return;
 e.respondWith((async()=>{
  const cache=await caches.open(version);
  if(!files.includes(path))return await cache.match(url.href)||fetch(e.request);
  try{
   const response=await fetch(e.request,{signal:AbortSignal.timeout(9000)});
   if(!response.ok)throw Error();
   await response.clone().json();
   await cache.put(url.href,response.clone()).catch(()=>{});
   return response;
  }catch{
   const saved=await cache.match(url.href);
   if(!saved)return Response.error();
   const client=await self.clients.get(e.clientId);
   client?.postMessage('snapshot');
   return saved;
  }
 })());
});
