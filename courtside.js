'use strict';
const Courtside = (() => {
  const byId = id => document.getElementById(id);
  const zone = 'Asia/Taipei';
  const clock = value => new Date(value).toLocaleString('zh-TW', {
    timeZone: zone, month:'numeric', day:'numeric', hour:'2-digit', minute:'2-digit', hour12:false
  });
  const day = value => new Date(value).toLocaleDateString('sv-SE',{timeZone:zone});
  const statuses = {Out:'缺席',Doubtful:'極可能缺席',Questionable:'出賽存疑',Probable:'預計出賽',Available:'可出賽'};
  const node = (tag,text,cls='') => {
    const item=document.createElement(tag);
    item.className=cls;
    item.textContent=text;
    return item;
  };
  async function read(url) {
    const response=await fetch(url,{cache:'no-store',signal:AbortSignal.timeout(10000)});
    if(!response.ok) throw Error('資料讀取失敗');
    return response.json();
  }
  function reason(text){
    return text.replace('G League - On Assignment','發展聯盟下放').replace('G League - Two-Way','發展聯盟雙向合約')
      .replace('Personal Reasons','個人因素').replace('Injury/Illness','傷病').replace('Rest','輪休');
  }
  function fresh(game){
    const injuries={...game.injuries};
    let expired=false;
    for(const side of ['home','away']){
      const report=injuries[side];
      if(report?.observed_utc && !(Date.now()-Date.parse(report.observed_utc)<=10800000)){
        injuries[side]={...report,status:'expired'};
        expired=true;
      }
    }
    if(!expired) return game;
    const p=game.baseline_home_probability;
    return {...game,injuries,home_win_probability:p,away_win_probability:1-p,
      injuries_in_model:false,player_roles_in_model:false};
  }
  function reports(games,names){
    const select=byId('injury-team'), list=byId('injury-list');
    if(select.options.length===1) for(const [id,name] of names) select.add(new Option(name,id));
    function draw(){
      const open=new Set([...list.querySelectorAll('details[open]')].map(d=>d.dataset.key));
      list.replaceChildren();
      const rows=[];
      for(const g of games) for(const side of ['away','home']){
        const r=g.injuries?.[side];
        if(r?.observed_utc && (!select.value || select.value===String(g[side]))) rows.push({g,side,r});
      }
      const label=byId('injury-age');
      label.className=rows.some(x=>x.r.status==='verified')?'muted':'warn';
      label.textContent=rows.length?'台灣時間 · 報告逾 3 小時停用勝率調整。缺席原因含傷病、下放與個人因素。':'目前沒有這個範圍的賽前報告，出賽狀態未確認。';
      for(const {g,side,r} of rows){
        const d=node('details','');
        d.dataset.key=g.id+side;
        d.open=open.has(d.dataset.key);
        const state=r.status==='expired'?'已過期':r.status==='verified'?'列名 '+r.players.length+' 人':'尚未確認';
        d.append(node('summary',names.get(String(g[side]))+' · '+state+' ｜ 報告 '+clock(r.observed_utc)));
        d.append(node('p','開賽 '+clock(g.date)+' · '+names.get(g.away)+' @ '+names.get(g.home),'muted'));
        for(const player of r.players||[]) d.append(node('p',[player.name,statuses[player.status]||'待確認',reason(player.reason||'')].filter(Boolean).join(' · ')));
        if(r.source_url?.startsWith('https://ak-static.cms.nba.com/')){
          const a=node('a','NBA 官方報告 ↗');a.href=r.source_url;a.target='_blank';a.rel='noopener';d.append(a);
        }
        list.append(d);
      }
    }
    select.onchange=draw;
    draw();
  }
  async function returns(teams){
    const box=byId('return-dates'),select=byId('injury-team');
    try{
      const feed=await read('https://site.api.espn.com/apis/site/v2/sports/basketball/nba/injuries').catch(async()=>{
        const item=(await read('data/boxes.json')).returns;
        if(!item||Date.now()-Date.parse(item.stamp)>86400000)throw Error();
        return item;
      });
      const groups=feed.injuries.filter(g=>teams.has(String(g.id)));
      function draw(){
        box.replaceChildren();
        const today=new Date().toLocaleDateString('sv-SE',{timeZone:'America/New_York'});
        for(const group of groups){
          if(select.value && select.value!==String(group.id))continue;
          const items=group.injuries.filter(i=>i.athlete?.displayName && /^\d{4}-\d{2}-\d{2}$/.test(i.details?.returnDate) && i.details.returnDate>=today);
          if(!items.length)continue;
          const d=node('details','');
          d.open=!!select.value;
          d.append(node('summary',teams.get(String(group.id)).zh+' · '+items.length+' 人'));
          for(const i of items)d.append(node('p',i.athlete.displayName+' · 預估 '+i.details.returnDate+(i.date?' · 消息 '+clock(i.date)+'（台灣時間）':'')));
          box.append(d);
        }
        if(!box.childElementCount)box.textContent='目前沒有可列出的預估復出日。';
        if(feed.stamp)box.prepend(node('p','ESPN 快照 · 台灣時間 '+clock(feed.stamp),'muted'));
      }
      select.addEventListener('change',draw);
      draw();
    }catch{box.textContent='ESPN 復出資訊暫時無法讀取。';}
  }
  function fromEvent(event){
    const competition=event.competitions[0], status=competition.status;
    const sides=Object.fromEntries(competition.competitors.map(t=>[t.homeAway,t]));
    const state=status.type.state;
    let phase=clock(event.date);
    if(status.type.completed) phase='終場';
    else if(state==='in') phase=status.type.name==='STATUS_HALFTIME'?'中場休息':
      (status.period>4?'延長 '+(status.period-4):'第 '+status.period+' 節')+' · '+status.displayClock;
    else if(status.type.name!=='STATUS_SCHEDULED') phase='賽程異動';
    return {id:event.id,date:event.date,home:sides.home.team.id,away:sides.away.team.id,
      h:state==='pre'?null:sides.home.score,a:state==='pre'?null:sides.away.score,phase,live:state==='in'};
  }
  function scores(teams){
    let offset=0,request=0;
    const strip=byId('score-strip'),note=byId('score-time');
    const archive=read('data/games.json').catch(()=>null);
    function paint(games){
      const scroll=strip.scrollLeft;
      strip.replaceChildren();
      if(!games.length) strip.append(node('p','這天沒有收錄賽事。','muted'));
      for(const game of games){
        const card=node('article','',game.live?'match live':'match');
        card.append(node('small',game.phase || (game.h!=null?'終場':Date.parse(game.date)<Date.now()?'比分待更新':clock(game.date))));
        for(const side of ['away','home']){
          const team=teams.get(String(game[side]));
          const score=side==='home'?game.h:game.a,other=side==='home'?game.a:game.h;
          const row=node('div','',Number(score)>Number(other)?'score-row won':'score-row');
          if(team?.logo){const img=new Image();img.alt='';img.src=team.logo;row.append(img);}
          row.append(node('span',team?.zh||game[side]),node('b',score??'—'));
          card.append(row);
        }
        const action=node('button',game.h==null&&!game.live&&Date.parse(game.date)>Date.now()?'賽前分析與估分 ↗':'單場數據與熱區 ↗','room-link');
        action.onclick=()=>GameRoom.open(game,k=>teams.get(String(k))?.zh||k,read);
        card.append(action);
        strip.append(card);
      }
      strip.scrollLeft=scroll;
    }
    async function refresh(change=false){
      const id=++request;
      const today=day(Date.now());
      const start=Date.parse(today+'T00:00:00+08:00')+offset*86400000;
      const date=day(start);
      byId('today').textContent=offset?date.slice(5)+' · 回今天':date.slice(5)+' 今天';
      if(change){strip.replaceChildren();note.textContent='讀取賽程中…';}
      const snapshot=await archive;
      if(id!==request)return;
      const fallback=(snapshot?.games||[]).filter(g=>day(g.date)===date);
      if(change) paint(fallback);
      try{
        const dates=[start,start+86399999].map(t=>new Date(t).toLocaleDateString('sv-SE',{timeZone:'America/New_York'}).replaceAll('-',''));
        const results=await Promise.all(dates.map(d=>read('https://site.api.espn.com/apis/site/v2/sports/basketball/nba/scoreboard?dates='+d)));
        if(id!==request)return;
        const games=new Map(results.flatMap(r=>r.events).filter(e=>day(e.date)===date).map(e=>[e.id,fromEvent(e)]));
        if(!games.size && fallback.length)throw Error();
        paint([...games.values()].sort((a,b)=>a.date.localeCompare(b.date)));
        note.className='muted';note.textContent='ESPN · 台灣時間 '+clock(Date.now())+' 讀取 · 每分鐘刷新';
      }catch{
        if(id!==request)return;
        const cached=await read('data/boxes.json').catch(()=>null);
        if(id!==request)return;
        paint(fallback.map(g=>{
          const box=cached?.games[g.id];
          if(g.h!=null||!box)return g;
          return {...g,a:box.sides[0].score,h:box.sides[1].score,
           phase:(box.status.type.completed?'終場':'比賽快照')+' · '+clock(box.stamp)};
        }));
        note.className='warn';
        note.textContent=snapshot?'即時連線失敗 · 賽程快照 '+clock(snapshot.reconciled_utc||snapshot.updated):'賽程暫時無法讀取';
      }
    }
    byId('prev-day').onclick=()=>{offset--;refresh(true);};
    byId('next-day').onclick=()=>{offset++;refresh(true);};
    byId('today').onclick=()=>{offset=0;refresh(true);};
    byId('reload-scores').onclick=()=>refresh();
    refresh(true);
    setInterval(()=>{if(!document.hidden)refresh();},60000);
    document.addEventListener('visibilitychange',()=>{if(!document.hidden)refresh();});
  }
  async function track(name){
    const label=byId('track-summary');
    try{
      const rows=Object.values(await read('data/model/track.json')).filter(x=>!x.void).sort((a,b)=>b.date.localeCompare(a.date));
      const done=rows.filter(r=>r.result===0||r.result===1);
      const hit=r=>(r.home_win_probability>=.5)===Boolean(r.result);
      const correct=done.filter(hit).length;
      const loss=done.reduce((sum,r)=>sum+(r.home_win_probability-r.result)**2,0);
      label.textContent=done.length?'實戰命中 '+correct+' / '+done.length+'（'+(100*correct/done.length).toFixed(1)+'%） · 布里爾分數 '+(loss/done.length).toFixed(3):'已封存 '+rows.length+' 場，等待完賽後計算命中率。';
      const table=node('table','');
      const header=table.createTHead().insertRow();
      for(const title of ['客隊 @ 主隊','開賽','封存時間','主勝率','結果'])header.append(node('th',title));
      const body=table.createTBody();
      for(const r of rows.slice(0,50)){
        const row=body.insertRow();
        for(const value of [name(r.away)+' @ '+name(r.home),clock(r.date),clock(r.recorded_utc),(100*r.home_win_probability).toFixed(1)+'%',r.result==null?'待結算':hit(r)?'命中':'未命中'])row.insertCell().textContent=value;
      }
      byId('track-list').replaceChildren(table);
    }catch{label.textContent='暫時無法讀取封存紀錄。';}
  }
  async function start(zh,getRosters){
    function nav(){
      for(const a of document.querySelectorAll('.nav-link'))a.classList.toggle('current',a.hash===(location.hash||'#scores'));
    }
    window.addEventListener('hashchange',nav);nav();
    const roster=await getRosters().catch(()=>({teams:[]}));
    const teams=new Map(roster.teams.map(t=>[String(t.id),{...t,zh:zh[t.name]||t.name}]));
    const name=id=>teams.get(String(id))?.zh||id;
    scores(teams);track(name);
    const select=byId('injury-team');
    if(select.options.length===1) for(const [id,t] of teams) select.add(new Option(t.zh,id));
    returns(teams);
    const box=byId('changes');
    box.textContent=roster.updated_at_utc?'名單比對時間 '+clock(roster.updated_at_utc)+' · 異動原因以球隊公告為準。':'名單暫時無法讀取。';
    if(!roster.changes?.length)box.append(node('p','尚無已記錄的名單異動。'));
    for(const change of [...(roster.changes||[])].reverse().slice(0,30)){
      box.append(node('p',clock(change.time)+'　'+change.name+'　'+(name(change.old)||'新加入')+' → '+(name(change.new)||'離開名單')));
    }
  }
  return {start,reports,reason,fresh,read};
})();
