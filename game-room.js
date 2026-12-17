'use strict';
const GameRoom=(()=>{
 const el=id=>document.getElementById(id);
 const panel=el('game-room'),content=el('room-body'),note=el('room-note');
 const make=(tag,text,cls='')=>{const n=document.createElement(tag);n.className=cls;n.textContent=text;return n;};
 const time=t=>new Date(t).toLocaleString('zh-TW',{timeZone:'Asia/Taipei',month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit',hour12:false});
 let session;
 function table(parent,headers,rows){
  const wrap=make('div','','room-scroll'),t=make('table','');
  const head=t.createTHead().insertRow(),body=t.createTBody();
  headers.forEach(x=>head.append(make('th',x)));
  for(const values of rows){const row=body.insertRow();for(const value of values)row.insertCell().textContent=value;}
  wrap.append(t);parent.append(wrap);
 }
 function renderBox(ctx){
  const t=ctx.data.sides[ctx.side],cols=['MIN','PTS','REB','AST','FG','3PT','FT','STL','BLK','TO','PF','+/-'];
  if(!t.players.length){content.append(make('p','尚未公布單場數據。'));return;}
  const rows=t.players.map(p=>[p.name+(p.dnp?'（未上場）':p.starter?'（先發）':''),...cols.map(k=>p.stats[k])]);
  rows.push(['球隊總計',...cols.map(k=>t.total[k])]);
  table(content,['球員','分鐘','得分','籃板','助攻','投籃','三分','罰球','抄截','阻攻','失誤','犯規','正負值'],rows);
  content.append(make('p','左右滑動查看完整數據。投籃、三分與罰球依序為命中及出手數。','muted'));
 }
 function renderMap(ctx){
  const {shots,sides}=ctx.data,t=sides[ctx.side];
  const tool=make('div','','room-filter');
  function select(name,key,options){
   const field=make('select','');field.setAttribute('aria-label',name);
   options.forEach(([title,value])=>field.add(new Option(title,String(value))));
   field.value=ctx[key];
   if(field.selectedIndex<0){field.selectedIndex=0;ctx[key]='';}
   field.onchange=()=>{ctx[key]=field.value;plot();field.blur();};tool.append(field);
  }
  select('投籃球員','player',[['全隊',''],...t.players.filter(p=>!p.dnp).map(p=>[p.name,p.key])]);
  const quarters=[...new Set(shots.map(p=>p.quarter).filter(Number.isInteger))].sort((a,b)=>a-b);
  select('節次','period',[['全場',''],...quarters.map(n=>[n>4?'延長 '+(n-4):'第 '+n+' 節',n])]);
  const chart=make('div','','shot-map');
  content.append(tool,chart);
  function plot(){
   chart.replaceChildren();
   const all=shots.filter(p=>p.team===t.key&&(!ctx.player||ctx.player===p.player)&&(!ctx.period||ctx.period===String(p.quarter)));
   const valid=all.filter(s=>s.valid);
   if(!valid.length){chart.append(make('p','這個範圍沒有可繪製的半場投籃座標。'));return;}
   const sum=arr=>arr.filter(a=>a.hit).length;
   const rate=arr=>arr.length?(100*sum(arr)/arr.length).toFixed(1)+'%':'—';
   const left=make('div',''),right=make('div','');
   const canvas=make('canvas','');canvas.width=1000;canvas.height=940;
   canvas.setAttribute('role','img');canvas.setAttribute('aria-label','投籃位置，分區命中率見表格');
   const c=canvas.getContext('2d');c.scale(20,20);c.fillStyle='#ebf3ff';c.fillRect(0,0,50,47);
   // Draw zone colors in order from the three-point area toward the rim.
   const zones=['籃下','禁區其他','中距離','底角三分','其他三分'];
   const groups=zones.map(z=>valid.filter(p=>p.zone===z));
   function color(i){
    const a=groups[i];if(!a.length)return '#eef3fb';
    return ['#ccdfff','#abcfff','#ffe2a9','#ffb579','#ff916b'][Math.min(4,Math.floor(5*sum(a)/a.length))];
   }
   c.fillStyle=color(4);c.fillRect(0,0,50,47);c.fillStyle=color(3);c.fillRect(0,32.75,50,14.25);
   c.lineWidth=.16;c.strokeStyle='#728eb8';
   const arc=(x,y,r)=>c.arc(x,y,r,0,Math.PI*2);
   const theta=Math.acos(22/23.75);
   c.beginPath();c.moveTo(3,47);c.arc(25,41.75,23.75,Math.PI+theta,2*Math.PI-theta);c.lineTo(47,47);
   c.fillStyle=color(2);c.fill();c.stroke();
   c.fillStyle=color(1);c.fillRect(17,28,16,19);c.strokeRect(17,28,16,19);
   c.beginPath();arc(25,28,6);c.stroke();
   c.fillStyle=color(0);c.beginPath();arc(25,41.75,4);c.fill();c.stroke();
   c.strokeStyle='#193966';c.beginPath();arc(25,41.75,.75);c.moveTo(22,43);c.lineTo(28,43);c.stroke();
   for(const {x,y,hit} of valid){
    const v=41.75-y;c.beginPath();c.lineWidth=.21;
    if(hit){arc(x,v,.55);c.fillStyle='#047857';c.fill();c.strokeStyle='white';}
    else{c.strokeStyle='#8b1742';c.moveTo(x-.42,v-.42);c.lineTo(x+.42,v+.42);c.moveTo(x-.42,v+.42);c.lineTo(x+.42,v-.42);}
    c.stroke();
   }
   left.append(canvas,make('p','🟢 命中　✕ 未進　底色由藍至橘代表命中率由低至高。','muted'));
   right.append(make('h3','半場 '+sum(valid)+' / '+valid.length+'　'+rate(valid)));
   table(right,['區域','命中 / 出手','命中率'],zones.map((z,i)=>[z,sum(groups[i])+' / '+groups[i].length,rate(groups[i])]));
   right.append(make('p','依 ESPN 逐球座標近似分區，不含罰球。另有 '+(all.length-valid.length)+' 次未繪製（超出半場、座標缺漏或統計未列入的壓哨投籃）。實際投籃統計以單場數據為準。','muted'));
   chart.append(left,right);
  }
  plot();
 }
 function render(ctx){
  const scroll=content.querySelector('.room-scroll')?.scrollLeft||0;
  content.replaceChildren();
  const tabs=make('div','','room-tabs');
  function button(label,selected,fn){
   const b=make('button',label);b.setAttribute('aria-pressed',String(selected));b.onclick=fn;tabs.append(b);
  }
  ctx.data.sides.forEach((t,i)=>button(ctx.name(t.key),ctx.side===i,()=>{ctx.side=i;ctx.player='';render(ctx);}));
  button(ctx.map?'查看數據':'投籃熱區',ctx.map,()=>{ctx.map=!ctx.map;render(ctx);});
  content.append(tabs);
  if(ctx.map)renderMap(ctx);else renderBox(ctx);
  const scroller=content.querySelector('.room-scroll');if(scroller)scroller.scrollLeft=scroll;
 }
 async function preview(ctx){
  const g=ctx.game;
  const [history,doc]=await Promise.all([ctx.read('data/games.json'),ctx.read('data/model/predictions.json').catch(()=>null)]);
  if(session!==ctx)return;
  const prob=doc?.predictions?.find(p=>String(p.id)===String(g.id)&&p.date===g.date&&String(p.home)===String(g.home)&&String(p.away)===String(g.away));
  const m=Matchup.forecast(history.games,g);
  if(!m){note.textContent='尚無足夠賽前樣本或已到開賽時間，暫不估分。';return;}
  note.textContent='賽前分析 · 台灣時間 '+time(g.date)+' 開賽';
  const score=make('div','','room-score');
  for(const [i,key] of ['away','home'].entries()){
   const item=make('div',ctx.name(g[key])+(i?' · 主':' · 客'));
   item.append(make('strong',m.scores[i].toFixed(1)));score.append(item);
  }
  content.append(make('h3','預估得分'),score);
  const p=prob&&Courtside.fresh(prob);
  if(p&&Number.isFinite(p.home_win_probability)&&Date.now()-Date.parse(doc.generated_utc)<=86400000){
   const pct=p.home_win_probability*100;
   content.append(make('p','賽前勝率　'+ctx.name(g.away)+' '+(100-pct).toFixed(1)+'%　／　'+ctx.name(g.home)+' '+pct.toFixed(1)+'%'+(p.injuries_in_model?'（已納入傷兵）':'（未套用傷兵修正）')));
  }else content.append(make('p','尚無符合本場時間的有效勝率預測。','muted'));
  table(content,['近 10 場','勝敗','場均得分','場均失分'],['away','home'].map(k=>[ctx.name(g[k]),m[k].wins+' 勝 '+(10-m[k].wins)+' 敗',m[k].scored.toFixed(1),m[k].allowed.toFixed(1)]));
  const delta=m.scores[1]-m.scores[0],attack=m.home.scored-m.away.scored;
  content.append(make('h3','對戰重點'),make('p',(Math.abs(attack)<.05?'雙方近期場均得分持平':ctx.name(attack>0?g.home:g.away)+' 近十場平均多得 '+Math.abs(attack).toFixed(1)+' 分')+'。'+
   (Math.abs(delta)<1?'模型估計兩隊差距不到 1 分。':'模型估計'+ctx.name(delta>0?g.home:g.away)+'領先約 '+Math.abs(delta).toFixed(1)+' 分。')+
   (Math.abs(delta)<m.mae?'分差小於單隊得分的歷史平均絕對誤差，勝負仍有變數。':'')));
  content.append(make('p','得分以嶺迴歸依主客場及近十場攻防估算，含延長賽，不含傷兵，與勝率分開計算。依比賽日切分，前 '+m.train+' 場訓練，後 '+m.test+' 場測試，單隊平均絕對誤差 '+m.mae.toFixed(1)+' 分。文字由數據自動整理。','muted'));
 }
 async function load(ctx){
  if(ctx.busy||session!==ctx)return;
  ctx.busy=true;
  if(ctx.preview&&Date.parse(ctx.game.date)<=Date.now()){
   ctx.preview=false;content.replaceChildren();note.textContent='已到開賽時間，正在讀取賽況…';
  }
  try{
   if(Date.parse(ctx.game.date)>Date.now()&&!ctx.game.live&&ctx.game.h==null){
    ctx.preview=true;content.replaceChildren();await preview(ctx);return;
   }
   let data;
   try{
    data=Matchup.box(await ctx.read('https://site.api.espn.com/apis/site/v2/sports/basketball/nba/summary?event='+encodeURIComponent(ctx.game.id)),ctx.game);
   }catch(error){
    const copy=(await ctx.read('data/boxes.json')).games[ctx.game.id];
    if(!copy||copy.sides[0].key!==String(ctx.game.away)||copy.sides[1].key!==String(ctx.game.home))throw error;
    data={...copy,shots:copy.shots.map(([team,player,quarter,hit,valid,x,y,zone])=>({team,player,quarter,hit,valid,x,y,zone}))};
   }
   if(session!==ctx)return;
   ctx.data=data;
   const done=data.status?.type?.completed;
   ctx.done=done;
   const state=done?'終場':data.status?.type?.state==='in'?'進行中':'待更新';
   note.textContent=state+'　'+data.sides.map(t=>t.score).join(' : ')+'　· ESPN '+(data.stamp?'快照 '+time(data.stamp):time(Date.now())+' 讀取')+(done?'':' · 每分鐘重試更新');
   if(content.contains(document.activeElement)&&document.activeElement.tagName==='SELECT'){
    document.activeElement.onblur=()=>{if(session===ctx)render(ctx);};
   }else render(ctx);
  }catch{
   if(session===ctx)note.textContent=ctx.data?'更新失敗，保留上次讀取的數據。':'暫時無法取得本場資料，請稍後重試。';
  }finally{ctx.busy=false;}
 }
 function open(game,name,read){
  const ctx=session={game,name,read,side:0,player:'',period:'',map:false};
  el('room-title').textContent=name(game.away)+' @ '+name(game.home);
  note.textContent='正在讀取賽事…';content.replaceChildren();panel.showModal();panel.scrollTop=0;load(ctx);
 }
 el('room-close').onclick=()=>panel.close();
 el('room-refresh').onclick=()=>load(session);
 panel.onclose=()=>session=null;
 setInterval(()=>{if(session&&!session.done&&!document.hidden)load(session);},60000);
 return {open};
})();
