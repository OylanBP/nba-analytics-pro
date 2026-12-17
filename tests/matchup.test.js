const {test}=require('node:test');
const assert=require('node:assert/strict');
const {box,forecast}=require('../matchup');
const game={id:'a',home:'2',away:'1',date:'2028-01-01T12:00Z'};
test('exclude free throws, missing coordinates, duplicate plays and wrong games',()=>{
 const p={shootingPlay:true,pointsAttempted:2,coordinate:{x:25,y:0},scoreValue:2,team:{id:1},id:1};
 const doc={header:{id:'a',competitions:[{competitors:[{homeAway:'away',team:{id:1}},{homeAway:'home',team:{id:2}}]}]},
 plays:[p,p,{...p,id:2,pointsAttempted:1},{...p,id:3,coordinate:null},{...p,id:4,coordinate:{x:30,y:60}},{...p,id:5,pointsAttempted:3,coordinate:{x:2,y:0},scoreValue:0}]};
 assert.deepEqual(box(doc,game).shots.map(p=>p.zone),['籃下','未繪製','未繪製','底角三分']);
 assert.throws(()=>box(doc,{...game,id:'b'}));
});
test('estimate uses only completed earlier dates, with no post-tip output',()=>{
 const data=Array.from({length:320},(_,i)=>({...game,id:String(i),date:new Date(Date.UTC(2027,0,i+1)).toISOString(),h:103+i%10,a:90+i%11}));
 const now=Date.parse(game.date)-1000;
 const m=forecast(data,game,now);
 assert.equal(m.train+m.test,310);assert.ok(m.mae>0&&m.scores.every(Number.isFinite));
 assert.equal(forecast(data,game,now+1000),null);
 assert.equal(forecast(data.slice(0,20),game,now),null);
 assert.deepEqual(forecast([...data,{...game,h:205,a:121,date:'2028-01-01T00:00Z'}],game,now),m);
});
test('omit missed heaves only when supported by both official field goal counts',()=>{
 const competitors=[{homeAway:'away',team:{id:1}},{homeAway:'home',team:{id:2}}];
 const group={labels:['FG'],totals:['0-0']};
 const doc={header:{id:'a',competitions:[{competitors}]},boxscore:{players:[{team:{id:1},statistics:[group]}]},
  plays:[{shootingPlay:true,pointsAttempted:3,type:{text:'Heave Jump Shot'},coordinate:{x:3,y:37},scoreValue:0,team:{id:1}}]};
 assert.equal(box(doc,game).shots[0].valid,false);
 group.totals=['0-1'];
 assert.equal(box(doc,game).shots[0].valid,true);
});
