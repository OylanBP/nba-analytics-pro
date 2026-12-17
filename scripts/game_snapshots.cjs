// Keep only the fields displayed by the game room. Never replace a final with live data.
const fs=require('node:fs');
const Matchup=require('../matchup.js');
const output='data/boxes.json';
const now=Date.now(), hour=3600000;
const api='https://site.api.espn.com/apis/site/v2/sports/basketball/nba/';
async function get(key){
 const uri=key==='injuries'?key:'summary?event='+key;
 const response=await fetch(api+uri,{signal:AbortSignal.timeout(12000)});
 if(!response.ok)throw Error('HTTP '+response.status);
 return response.json();
}
async function archive(read=get){
 const prev=fs.existsSync(output)?JSON.parse(fs.readFileSync(output)):{games:{}};
 const entries=JSON.parse(fs.readFileSync('data/games.json')).games.filter(g=>{
  const elapsed=now-Date.parse(g.date);
  return elapsed>=0&&elapsed<72*hour;
 });
 const result={source:api,games:{},returns:prev.returns};
 for(const g of entries){
  const old=prev.games[g.id];
  if(old)result.games[g.id]=old;
  if(old?.status.type.completed&&(old.sides.every(t=>t.players.length)&&old.shots.length))continue;
  try{
   const data=Matchup.box(await read(g.id),g);
   const done=data.status?.type?.completed;
   if(!done&&data.status?.type?.state!=='in')continue;
   if(!done&&(old?.status.type.completed||g.h!=null))continue;
   if(g.h!=null&&(Number(data.sides[0].score)!==g.a||Number(data.sides[1].score)!==g.h))continue;
   if(!data.sides.every(t=>t.players.length))continue;
   data.shots=data.shots.filter(s=>s.team&&s.player).map(s=>[s.team,s.player,s.quarter,s.hit,s.valid,s.x,s.y,s.zone]);
   data.stamp=new Date().toISOString();
   result.games[g.id]=data;
  }catch(e){console.warn('::warning::ESPN game',g.id,e.message);}
 }
 if(!prev.returns||now-Date.parse(prev.returns.stamp)>hour){
  try{
   const doc=await read('injuries');
   const injuries=doc.injuries.map(t=>({id:t.id,injuries:t.injuries.filter(x=>x.details?.returnDate&&x.athlete?.displayName)
    .map(x=>({date:x.date,athlete:{displayName:x.athlete.displayName},details:{returnDate:x.details.returnDate}}))}));
   if(injuries.length)result.returns={stamp:new Date().toISOString(),injuries};
  }catch(e){console.warn('::warning::ESPN returns',e.message);}
 }
 fs.writeFileSync(output,JSON.stringify(result)+'\n');
 console.log('Archived',Object.keys(result.games).length,'of',entries.length);
}
if(require.main===module)archive();
module.exports=archive;
