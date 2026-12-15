async function startClub({getRosters,getStats,teamNamesZh}){
 const $=id=>document.getElementById(id);
 const team=$('club-team'),player=$('club-player'),note=$('club-note');
 const key='oylan.club.v1',native=window.Capacitor?.isNativePlatform();
 let saved={teams:[],players:[],alerts:false};
 try{
  const x=JSON.parse(localStorage.getItem(key));
  if(Array.isArray(x?.teams)&&Array.isArray(x.players))saved=x;
 }catch{}
 function save(){
  try{localStorage.setItem(key,JSON.stringify(saved));}
  catch{note.textContent='裝置無法儲存偏好，本次變更只保留到關閉頁面。';}
 }
 const [roster,stats,doc]=await Promise.all([getRosters(),getStats().catch(()=>null),
  fetch('data/games.json').then(r=>r.json()).catch(()=>null)]);
 const teams=new Map(),players=new Map();
 for(const t of roster.teams){
  const id=String(t.id),title=teamNamesZh[t.name]||t.name;
  teams.set(id,title);team.add(new Option(title,id));
  for(const p of t.players)players.set(String(p.id),{team:id,name:p.name});
 }
 function options(){
  player.replaceChildren();
  for(const [id,p] of players)if(p.team===team.value)player.add(new Option(p.name,id));
  buttons();
 }
 function buttons(){
  $('star-team').textContent=saved.teams.includes(team.value)?'★ 取消球隊':'☆ 收藏球隊';
  $('star-player').textContent=saved.players.includes(player.value)?'★ 取消球員':'☆ 收藏球員';
  $('star-player').disabled=!player.value;
  $('star-team').disabled=!team.value;
 }
 const label=g=>teams.get(String(g.away))+' @ '+teams.get(String(g.home));
 const clock=date=>new Date(date).toLocaleString('zh-TW',{timeZone:'Asia/Taipei',month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit',hour12:false});
 function schedule(){
  const followed=new Set([...saved.teams,...saved.players.map(id=>players.get(id)?.team)]);
  return (doc?.games||[]).filter(g=>g.h==null&&Date.parse(g.date)>Date.now()&&
    (followed.has(String(g.home))||followed.has(String(g.away)))).sort((a,b)=>a.date.localeCompare(b.date));
 }
 function calendar(g){
  const stamp=t=>new Date(t).toISOString().replace(/[-:]/g,'').split('.')[0]+'Z';
  const start=Date.parse(g.date);
  const data=['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//OylanBP//Court Insights//ZH','BEGIN:VEVENT',
   'UID:'+g.id+'@oylanbp.github.io','DTSTAMP:'+stamp(Date.now()),'DTSTART:'+stamp(start),
   'DTEND:'+stamp(start+9000000),'SUMMARY:'+label(g),'BEGIN:VALARM','ACTION:DISPLAY','DESCRIPTION:比賽即將開始',
   'TRIGGER:-PT15M','END:VALARM','END:VEVENT','END:VCALENDAR',''].join('\r\n');
  const a=document.createElement('a');
  a.href=URL.createObjectURL(new Blob([data],{type:'text/calendar;charset=utf-8'}));
  a.download='game-'+g.id+'.ics';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),60000);
 }
 function draw(){
  buttons();
  const list=$('stars');list.replaceChildren();
  for(const type of ['teams','players'])for(const id of saved[type]){
   const row=document.createElement('li'),remove=document.createElement('button');
   let name=teams.get(id);
   if(type==='players'){
    const p=players.get(id),s=stats?.players?.[id];
    name=p?p.name+' · '+teams.get(p.team)+(s?' · 場均 '+(s.pts??'—')+' 分／'+(s.reb??'—')+' 籃板／'+(s.ast??'—')+' 助攻':''):'已離隊球員 '+id;
   }
   row.textContent=name||id;remove.textContent='移除';remove.setAttribute('aria-label','移除 '+name);
   remove.onclick=()=>toggle(type,id);row.append(remove);list.append(row);
  }
  if(!list.childElementCount)list.textContent='收藏球隊或球員，就能在這裡看到他們的賽程。';
  const matches=$('my-games');matches.replaceChildren();
  for(const g of schedule().slice(0,6)){
   const row=document.createElement('div');row.textContent=clock(g.date)+'　'+label(g);
   if(!native){
    const add=document.createElement('button');add.textContent='加入行事曆';add.onclick=()=>calendar(g);row.append(add);
   }
   matches.append(row);
  }
  if(list.childElementCount&&!matches.childElementCount)matches.textContent=doc?'目前沒有已公布的後續賽程。':'賽程暫時無法讀取。';
  $('alert-toggle').textContent=saved.alerts?'關閉賽前提醒':'開啟賽前提醒';
 }
 function toggle(type,id){
  if(!id)return;
  saved[type]=saved[type].includes(id)?saved[type].filter(n=>n!==id):[...saved[type],id];
  save();draw();sync();
 }
 let queue=Promise.resolve();
 function sync(){
  if(!native)return;
  queue=queue.then(async()=>{
   const plugin=window.clubNotifications;
   if(!plugin)throw Error();
   if(saved.alerts&&!doc){note.textContent='賽程無法讀取，沿用上次通知排程。';return;}
   const {notifications}=await plugin.getPending();
   if(notifications.length)await plugin.cancel({notifications:notifications.map(({id})=>({id}))});
   if(!saved.alerts)return;
   const next=schedule().filter(g=>Date.parse(g.date)>Date.now()+900000).slice(0,32);
   if(next.length)await plugin.schedule({notifications:next.map((g,i)=>({
    id:1000+i,title:'距開賽還有 15 分鐘',body:label(g)+' · '+clock(g.date),schedule:{at:new Date(Date.parse(g.date)-900000)}
   }))});
   note.textContent='已安排 '+next.length+' 場裝置提醒，請定期開啟 App 同步賽程。';
  }).catch(()=>note.textContent='裝置排程未完成，請檢查通知權限並重新開啟。');
 }
 team.onchange=options;player.onchange=buttons;
 $('star-team').onclick=()=>toggle('teams',team.value);
 $('star-player').onclick=()=>toggle('players',player.value);
 $('alert-toggle').onclick=async()=>{
  if(!saved.alerts&&native){
   try{if((await window.clubNotifications.requestPermissions()).display!=='granted')throw Error();}
   catch{note.textContent='請在裝置設定允許通知後再試。';return;}
  }
  saved.alerts=!saved.alerts;save();draw();sync();
  note.textContent=saved.alerts?'已開啟開賽前 15 分鐘提醒。':'已關閉賽前提醒，已匯入行事曆的活動請於行事曆管理。';
  check();
 };
 const seen=new Set();
 function check(){
  const alert=$('club-alert');
  if(native||!saved.alerts){alert.hidden=true;return;}
  const soon=schedule().filter(g=>Date.parse(g.date)-Date.now()<=900000);
  alert.hidden=!soon.length;alert.textContent=soon.map(g=>'即將開賽　'+clock(g.date)+' '+label(g)).join(' ／ ');
  for(const g of soon)if(!seen.has(g.id)){
   seen.add(g.id);
   if(window.Notification?.permission==='granted')navigator.serviceWorker?.getRegistration().then(reg=>reg?.showNotification('即將開賽',{body:label(g),tag:String(g.id),icon:'icons/192.png'})).catch(()=>{});
  }
 }
 if(native)$('alert-info').textContent='裝置會預排最多 32 場賽前 15 分鐘通知。賽程異動後請重新開啟同步。';
 else if(window.Notification&&'serviceWorker' in navigator){
  const grant=$('grant');grant.hidden=false;
  grant.onclick=async()=>{
   try{note.textContent=(await Notification.requestPermission())==='granted'?'已允許系統通知，請開啟賽前提醒並保持頁面運作。':'未獲授權，仍可用站內提醒。';}
   catch{note.textContent='此瀏覽器請改用行事曆提醒。';}
  };
 }
 options();draw();check();if(saved.alerts)sync();
 setInterval(check,30000);document.addEventListener('visibilitychange',check);
}
