'use strict';
const Matchup=(()=>{
 const id=x=>String(x);
 const avg=xs=>xs.reduce((a,b)=>a+b,0)/xs.length;
 function box(doc,game){
  if(id(doc.header?.id)!==id(game.id))throw Error('賽事識別碼不符');
  const competition=doc.header.competitions[0];
  const sides=['away','home'].map(side=>{
   const key=id(game[side]);
   const t=competition.competitors.find(c=>id(c.team.id)===key&&c.homeAway===side);
   if(!t)throw Error('對戰組合不符');
   const s=doc.boxscore?.players?.find(p=>id(p.team.id)===key)?.statistics?.[0];
   const values=stats=>Object.fromEntries((s?.labels||[]).map((k,i)=>[k,stats?.[i]||'—']));
   return {key,score:t.score??'—',total:values(s?.totals),players:(s?.athletes||[]).map(a=>({
    key:id(a.athlete.id),name:a.athlete.displayName,starter:a.starter,dnp:a.didNotPlay,stats:values(a.stats)
   }))};
  });
  const shots=[],seen=new Set();
  for(const p of doc.plays||[]){
   const points=p.pointsAttempted;
   if(!p.shootingPlay||![2,3].includes(points)||![0,points].includes(p.scoreValue))continue;
   if(p.id&&seen.has(p.id))continue;
   if(p.id)seen.add(p.id);
   const {x,y}=p.coordinate||{};
   const valid=Number.isFinite(x)&&Number.isFinite(y)&&x>=0&&x<=50&&y>=-5.25&&y<=41.75;
   const zone=!valid?'未繪製':points===3?(y<=9&&Math.abs(x-25)>=21?'底角三分':'其他三分'):
     Math.hypot(x-25,y)<=4?'籃下':Math.abs(x-25)<=8&&y<=13.75?'禁區其他':'中距離';
   shots.push({team:id(p.team?.id),player:id(p.participants?.[0]?.athlete?.id),quarter:p.period?.number,
    heave:/heave/i.test(p.type?.text||""),hit:p.scoreValue>0,valid,x,y,zone});
  }
  // Some missed heaves appear in play-by-play only. Reconcile against both team totals.
  for(const team of sides){
   const attempts=shots.filter(s=>s.team===team.key);
   const excluded=attempts.filter(s=>s.heave&&!s.hit);
   const made=attempts.filter(s=>s.hit).length;
   if(excluded.length&&team.total.FG===made+'-'+(attempts.length-excluded.length)){
    for(const s of excluded){s.valid=false;s.zone='未計入投籃';}
   }
  }
  return {sides,shots,status:competition.status};
 }
 // Two observations per game. Centered shooting/scoring averages and home indicator.
 function fit(rows){
  const n=6,A=Array.from({length:n},(_,i)=>Array.from({length:n+1},(_,j)=>i===j&&i?10:0));
  for(const {x,y} of rows)for(let i=0;i<n;i++){
   for(let j=0;j<n;j++)A[i][j]+=x[i]*x[j];
   A[i][n]+=x[i]*y;
  }
  for(let k=0;k<n;k++){
   const scale=A[k][k];
   for(let j=k;j<=n;j++)A[k][j]/=scale;
   for(let i=0;i<n;i++)if(i!==k){
    const v=A[i][k];
    for(let j=k;j<=n;j++)A[i][j]-=v*A[k][j];
   }
  }
  return x=>x.reduce((v,a,i)=>v+a*A[i][n],0);
 }
 function forecast(games,game,now=Date.now()){
  const tip=Date.parse(game.date);
  if(!(tip>now))return null;
  const days=new Map(),history=new Map(),rows=[];
  for(const g of games){
   if(!Number.isFinite(g.h)||!Number.isFinite(g.a)||g.h===g.a||Date.parse(g.date)>=now)continue;
   const date=g.date.slice(0,10);
   if(date>=game.date.slice(0,10))continue;
   if(!days.has(date))days.set(date,[]);
   days.get(date).push(g);
  }
  function form(team){
   const last=history.get(id(team))||[];
   if(last.length<10)return null;
   return {scored:avg(last.map(t=>t[0])),allowed:avg(last.map(t=>t[1])),wins:last.filter(t=>t[0]>t[1]).length};
  }
  const features=(a,b,home)=>[1,home,(a.scored-110)/10,(b.allowed-110)/10,(a.allowed-110)/10,(b.scored-110)/10];
  for(const day of [...days.keys()].sort()){
   for(const g of days.get(day)){
    const h=form(g.home),a=form(g.away);
    if(h&&a)rows.push({x:features(h,a,1),y:g.h,day},{x:features(a,h,0),y:g.a,day});
   }
   for(const g of days.get(day))for(const [team,pts,opp] of [[g.home,g.h,g.a],[g.away,g.a,g.h]]){
    const key=id(team);
    history.set(key,[...(history.get(key)||[]),[pts,opp]].slice(-10));
   }
  }
  const h=form(game.home),a=form(game.away);
  if(!a||!h||rows.length<400)return null;
  const day=rows[Math.floor(rows.length*.8)].day;
  const train=rows.filter(r=>r.day<day),test=rows.slice(train.length);
  if(!train.length||!test.length)return null;
  const holdout=fit(train),predict=fit(rows);
  const mae=avg(test.map(r=>Math.abs(holdout(r.x)-r.y)));
  return {mae,train:train.length/2,test:test.length/2,from:day,away:a,home:h,
   scores:[predict(features(a,h,0)),predict(features(h,a,1))]};
 }
 return {box,forecast};
})();
if(typeof module!=='undefined')module.exports=Matchup;
