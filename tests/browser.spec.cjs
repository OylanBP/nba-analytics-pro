const { test, expect } = require('@playwright/test');

const base = process.env.TEST_BASE_URL || 'http://127.0.0.1:8765';
const pages = [
  { name: 'desktop', viewport: { width: 1440, height: 900 } },
  { name: 'iPhone 13', viewport: { width: 390, height: 844 }, isMobile: true, deviceScaleFactor: 3, hasTouch: true },
  { name: 'small mobile', viewport: { width: 320, height: 740 }, isMobile: true, hasTouch: true },
];

for (const profile of pages) {
  test.describe(profile.name, () => {
    test.use({ viewport: profile.viewport, isMobile: !!profile.isMobile, hasTouch: !!profile.hasTouch, deviceScaleFactor: profile.deviceScaleFactor || 1 });

    test('loads actual data, navigates and avoids viewport overflow', async ({ page }, testInfo) => {
      const failures = [];
      page.on('pageerror', e => failures.push(e.message));
      await page.goto(base, { waitUntil: 'domcontentloaded' });
      await expect(page.locator('h1')).toContainText('聯盟總覽');
      await expect(page.locator('#standings-body tr').first()).toBeVisible();
      await expect.poll(async () => page.locator('#standings-body tr').count(), { timeout: 30000 }).toBeGreaterThan(1);
      await expect(page.locator('#data-status')).not.toContainText('失敗');
      await expect(page.locator('#standings-body')).not.toContainText('正在載入');
      await page.locator('.tab[data-conf="West"]').click();
      await expect(page.locator('.tab[data-conf="West"]')).toHaveAttribute('aria-selected', 'true');
      await page.locator('.tab[data-conf="East"]').click();
      await expect(page.locator('.tab[data-conf="East"]')).toHaveAttribute('aria-selected', 'true');
      await page.locator('.site-nav a[href="#league"]').click();
      await expect(page).toHaveURL(/#league$/);
      await expect(page.locator('#rank-stat')).toBeVisible();
      await expect(page.locator('#rank-table')).not.toContainText('載入中', { timeout: 30000 });
      await page.locator('.site-nav a[href="#forecast"]').click();
      await expect(page.locator('#forecast')).toBeVisible();
      await expect(page.locator('#trained-model-status')).not.toContainText('正在檢查', { timeout: 30000 });
      await page.screenshot({ path: testInfo.outputPath(profile.name.replaceAll(' ', '-') + '.png'), fullPage: true });
      const horizontalOverflow = await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 2);
      expect(horizontalOverflow, 'No document-wide horizontal scrolling; tables can scroll internally').toBe(false);
      expect(failures, 'No uncaught JavaScript exceptions').toEqual([]);
    });
  });
}

test('player and team selectors respond to input', async ({ page }) => {
  await page.goto(base, { waitUntil: 'domcontentloaded' });
  await expect.poll(async () => page.locator('#compare-a option').count(), { timeout: 30000 }).toBeGreaterThan(2);
  const options = await page.locator('#compare-a option').evaluateAll(items => items.map(x => x.value).filter(Boolean));
  expect(options.length).toBeGreaterThan(1);
  await page.locator('#compare-a').selectOption(options[0]);
  await page.locator('#compare-b').selectOption(options[1]);
  await expect(page.locator('#compare-output')).not.toContainText('等待戰績資料載入');
  await expect.poll(async () => page.locator('#pc-team-a option').count(), { timeout: 30000 }).toBeGreaterThan(2);
  await page.locator('#pc-team-a').selectOption({ index: 1 });
  await expect.poll(async () => page.locator('#pc-player-a option').count(), { timeout: 30000 }).toBeGreaterThan(1);
});

// Mock only page requests. The offline worker has its own integration test below.
test.describe('controlled network',()=>{
 test.use({serviceWorkers:'block'});
test('open forecast refreshes without duplicate games or notes', async ({page})=>{
  let reads=0;
  await page.clock.install();
  await page.route('**/data/model/predictions.json?*',route=>{
    reads++;
    return route.fulfill({json:{predictions:[{id:'fixture',home:'1',away:'2',
      date:new Date(Date.now()+86400000).toISOString(),home_win_probability:reads===1?.60:.65,
      away_win_probability:reads===1?.40:.35}]}});
  });
  await page.goto(base+'/#forecast',{waitUntil:'domcontentloaded'});
  const rows=page.locator('#trained-model-rows tr');
  await expect(rows.first()).toContainText('60.0%');
  await page.clock.fastForward(60001);
  await expect(rows.first()).toContainText('65.0%');
  await expect(rows).toHaveCount(2);
  await expect(page.locator('.injury-model-note')).toHaveCount(1);
});

test('v3 labels the role model and shows the player sample behind an adjustment', async ({page})=>{
  await page.route('**/data/model/predictions.json?*',route=>route.fulfill({json:{
    predictions:[{id:'fixture',home:'1',away:'2',date:new Date(Date.now()+86400000).toISOString(),
      baseline_home_probability:.50,home_win_probability:.55,away_win_probability:.45,
      injuries_in_model:true,player_roles_in_model:true, injuries:{
        away:{status:'verified',players:[{name:'測試球員',status:'Out',role:{games:10,minutes:32,points:21}}]},
        home:{status:'verified',players:[]}}}]
  }}));
  await page.goto(base+'/#forecast',{waitUntil:'domcontentloaded'});
  await expect(page).toHaveTitle(/v7\.5/);
  const details=page.locator('#trained-model-rows .injury-detail').first();
  await expect(details).toContainText('近 10 場平均 32 分鐘、21 分');
  await expect(details).toContainText('依球員角色調整');
  await expect(details).toContainText('50.0% → 55.0%');
});

});

for (const width of [1440,390,320]) {
 test(`sourced player backgrounds preserve stats at ${width}px`,async({page})=>{
  await page.setViewportSize({width,height:844});
  await page.goto(base);
  await page.locator('#standings-body .team-button').first().click();
  await page.locator('.player-open').first().click();
  const bio=page.locator('.player-background');
  await expect(bio).toContainText('出生日期');
  await expect(bio.locator('a').last()).toHaveAttribute('href',/^https:\/\/www\.espn\.com\/nba\/player\/bio/);
  await expect(page.locator('.profile-grid')).toContainText('得分');
  expect(await page.locator('.player-dialog').evaluate(e=>e.scrollWidth<=e.clientWidth+2)).toBe(true);
  await page.locator('#close-profile').click();
  await expect(page.locator('.player-modal')).toBeHidden();
 });
}

// Mock only page requests. The offline worker has its own integration test below.
test.describe('controlled network',()=>{
 test.use({serviceWorkers:'block'});
test('background failure can retry without hiding existing stats',async({page})=>{
 let fail=true;
 await page.route('**/data/biographies.json',route=>fail?route.fulfill({status:503,body:''}):route.continue());
 await page.goto(base);
 await page.locator('#standings-body .team-button').first().click();
 await page.locator('.player-open').first().click();
 await expect(page.locator('.player-background')).toContainText('暫時無法讀取');
 await expect(page.locator('.profile-grid')).toContainText('得分');
 fail=false;
 await page.getByRole('button',{name:'重新讀取背景'}).click();
 await expect(page.locator('.player-background')).toContainText('出生日期');
});

});

test('Curry story links to its checked source',async({page},testInfo)=>{
 const rosters=require('../data/rosters.json');
 const standings=require('../data/standings.json');
 const team=rosters.teams.find(t=>t.players.some(p=>String(p.id)==='3975'));
 const conf=standings.teams.find(t=>String(t.id)===String(team.id)).conference;
 await page.setViewportSize({width:390,height:844});
 await page.goto(base);
 await page.locator(`.tab[data-conf="${conf}"]`).click();
 await page.locator(`.team-button[data-id="${team.id}"]`).click();
 await page.locator('.player-open[data-player-id="3975"]').click();
 await expect(page.locator('.bio-story')).toContainText('Davidson');
 await expect(page.locator('.bio-story a')).toHaveAttribute('href','https://jr.nba.com/player-profile-stephen-curry/');
 await page.screenshot({path:testInfo.outputPath('player-background-mobile.png')});
});

test('VJ Edgecombe shows his sourced childhood story and existing stats',async({page})=>{
 const id='5124612';
 const rosters=require('../data/rosters.json');
 const standings=require('../data/standings.json');
 const team=rosters.teams.find(entry=>entry.players.some(player=>String(player.id)===id));
 test.skip(!team,'The player is no longer on the active roster.');
 const conf=standings.teams.find(entry=>String(entry.id)===String(team.id)).conference;
 await page.setViewportSize({width:320,height:844});
 await page.goto(base);
 await page.locator(`.tab[data-conf="${conf}"]`).click();
 await page.locator(`.team-button[data-id="${team.id}"]`).click();
 await page.locator(`.player-open[data-player-id="${id}"]`).click();
 const story=page.locator('.bio-story');
 await expect(story).toContainText('比米尼島');
 await expect(story.locator('a')).toHaveAttribute('href','https://www.theplayerstribune.com/vj-edgecombe-nba-philadelphia-76ers-basketball');
 await expect(page.locator('.profile-grid')).toContainText('得分');
});

// Mock only page requests. The offline worker has its own integration test below.
test.describe('controlled network',()=>{
 test.use({serviceWorkers:'block'});
test('v3.5 scoreboard, offline fallback, injury expiry and ledger',async({page})=>{
 const now=Date.now();
 let offline=false;
 await page.route('**/nba/injuries',route=>route.fulfill({json:{injuries:[{id:'2',injuries:[
   {athlete:{displayName:'Test'},details:{returnDate:'2099-01-01'}},
   {athlete:{displayName:'Old'},details:{returnDate:'2001-01-01'}}]}]}}));
 await page.route('**/nba/scoreboard?*',route=>offline?route.abort():route.fulfill({json:{events:[{
   id:'test',date:new Date(now).toISOString(),competitions:[{status:{type:{state:'in'},period:3,displayClock:'04:12'},
   competitors:[{homeAway:'home',team:{id:'2'},score:'78'},{homeAway:'away',team:{id:'13'},score:'70'}]}]
 }]}}));
 await page.route('**/data/model/predictions.json?*',route=>route.fulfill({json:{predictions:[{
   id:'test',home:'2',away:'13',date:new Date(now+3600000).toISOString(),
   home_win_probability:.65,away_win_probability:.35,baseline_home_probability:.55,injuries_in_model:true,
   injuries:{home:{status:'verified',observed_utc:new Date(now-14400000).toISOString(),players:[]}}
 }]}}));
 await page.goto(base);
 await expect(page.locator('#score-strip .match')).toHaveCount(1);
 await expect(page.locator('#score-strip')).toContainText('第 3 節');
 await expect(page.locator('#trained-model-rows')).toContainText('55.0%');
 await expect(page.locator('#injury-list')).toContainText('已過期');
 await expect(page.locator('#track-summary')).toContainText(/封存|實戰命中/);
 await page.locator('#injury-team').selectOption('2');
 await expect(page.locator('#return-dates')).toContainText('2099-01-01');
 await expect(page.locator('#return-dates')).not.toContainText('2001-01-01');
 offline=true;
 await page.locator('#reload-scores').click();
 await expect(page.locator('#score-time')).toContainText('快照');
});
});

test('install, keep both favorites offline and remove one on mobile',async({page,context})=>{
 await page.setViewportSize({width:320,height:740});
 await page.goto(base,{waitUntil:'domcontentloaded'});
 await page.waitForFunction(()=>!!navigator.serviceWorker.controller);
 await expect(page.locator('#cache-state')).toContainText('離線資料已備妥');
 await page.locator('a[href="#club"]').click();
 await page.locator('#club-team').selectOption('2');
 await page.locator('#star-team').click();
 await page.locator('#star-player').click();
 await expect(page.locator('#stars li')).toHaveCount(2);
 await page.locator('#alert-toggle').click();
 await expect(page.locator('#alert-toggle')).toHaveText('關閉賽前提醒');
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBeTruthy();
 await context.setOffline(true);
 await page.reload({waitUntil:'domcontentloaded'});
 await expect(page.locator('#connection')).toBeVisible();
 await expect(page.locator('#standings-body .team-button').first()).toBeVisible();
 await expect(page.locator('#stars li')).toHaveCount(2);
 await expect(page.locator('#alert-toggle')).toHaveText('關閉賽前提醒');
 await page.locator('#stars button').first().click();
 await expect(page.locator('#stars li')).toHaveCount(1);
});

test.describe('upcoming fixture',()=>{
 test.use({serviceWorkers:'block'});
 test('team and player follow the same game once and export a 15-minute alarm',async({page})=>{
  const date=new Date(Date.now()+600000).toISOString();
  await page.route('**/data/games.json',r=>r.fulfill({json:{games:[{id:'abc',home:'2',away:'1',date,season:2027}]}}));
  await page.goto(base+'/#club',{waitUntil:'domcontentloaded'});
  await page.locator('#club-team').selectOption('2');
  await page.locator('#star-team').click();
  await page.locator('#star-player').click();
  await page.locator('#alert-toggle').click();
  await expect(page.locator('#club-alert')).toContainText('即將開賽');
  await expect(page.locator('#my-games button')).toHaveCount(1);
  const event=page.waitForEvent('download');
  await page.locator('#my-games button').click();
  const file=await event;
  const ics=require('node:fs').readFileSync(await file.path(),'utf8');
  expect(ics).toContain('TRIGGER:-PT15M');
  expect(ics).toContain('DTSTART:'+date.replace(/[-:]/g,'').split('.')[0]+'Z');
  await page.locator('#alert-toggle').click();
  await expect(page.locator('#club-alert')).toBeHidden();
 });
});

test('on mobile open a game, switch teams, filter shot chart and open a preview',async({page})=>{
 await page.setViewportSize({width:320,height:744});
 const date=new Date(Date.now()-1000).toISOString();
 const sides=[{homeAway:'home',team:{id:'2'},score:'64'},{homeAway:'away',team:{id:'1'},score:'60'}];
 const competition={status:{type:{state:'in'},period:3,displayClock:'10:15'},competitors:sides};
 await page.route('**/nba/scoreboard?*',r=>r.fulfill({json:{events:[{id:'888',date,competitions:[competition]}]}}));
 await page.route('**/nba/summary?*',r=>r.fulfill({json:{
  header:{id:'888',competitions:[competition]},
  boxscore:{players:sides.map(s=>({team:s.team,statistics:[{labels:['PTS','MIN'],athletes:[{athlete:{id:s.team.id,displayName:'球員'+s.team.id},stats:['16','21']}]}]}))},
  plays:[{shootingPlay:true,period:{number:2},team:{id:'2'},participants:[{athlete:{id:'2'}}],scoreValue:2,pointsAttempted:2,coordinate:{x:25,y:1}}]
 }}));
 await page.goto(base,{waitUntil:'domcontentloaded'});
 await expect(page.locator('#score-strip')).toContainText('10:15');
 await page.locator('.match .room-link').first().click();
 await expect(page.locator('#room-body')).toContainText('球員1');
 await page.locator('.room-tabs button').nth(1).click();
 await expect(page.locator('#room-body')).toContainText('球員2');
 await page.getByRole('button',{name:'投籃熱區',exact:true}).click();
 await page.getByLabel('投籃球員').selectOption('2');
 await page.getByLabel('節次',{exact:true}).selectOption('2');
 await expect(page.locator('.shot-map canvas')).toBeVisible();
 await expect(page.locator('.shot-map')).toContainText('100.0%');
 expect(await page.locator('#game-room').evaluate(n=>n.scrollWidth<=n.clientWidth+1)).toBeTruthy();
 await page.locator('#room-close').click();
 await page.locator('#trained-model-rows .room-link').first().click();
 await expect(page.locator('#room-body')).toContainText('平均絕對誤差');
 await expect(page.locator('.room-score strong')).toHaveCount(2);
});

test('recent archived game opens when the summary feed is unavailable',async({page})=>{
 const games=require('../data/boxes.json').games;
 const key=Object.keys(games).find(k=>games[k].shots.length);
 test.skip(!key,'No recent games during break');
 const [away,home]=games[key].sides;
 const event={id:key,date:new Date().toISOString(),competitions:[{status:{type:{state:'post',completed:true}},
 competitors:[{homeAway:'home',team:{id:home.key},score:home.score},{homeAway:'away',team:{id:away.key},score:away.score}]}]};
 await page.route('**/nba/scoreboard?*',r=>r.fulfill({json:{events:[event]}}));
 await page.route('**/nba/summary?*',r=>r.abort());
 await page.goto(base,{waitUntil:'domcontentloaded'});
 await expect(page.locator('#score-time')).toContainText('每分鐘刷新');
 await page.locator('.match .room-link').first().click();
 await expect(page.locator('#room-note')).toContainText('快照');
 await expect(page.locator('#room-body table')).toBeVisible();
 await page.locator('.room-tabs button').last().click();
 await expect(page.locator('.shot-map canvas')).toBeVisible();
});

test('model leaderboard and calibration on narrow screens',async({page})=>{
  await page.setViewportSize({width:320,height:740});
  await page.goto(base+'/#quality',{waitUntil:'domcontentloaded'});
  const body=page.locator('#quality-body');
  await expect(body).not.toContainText('正在讀取',{timeout:15000});
  const data=await (await page.request.get(base+'/data/model/predictions.json')).json();
  if(!data.strength_evaluation){
    await expect(body).toContainText('尚無通過檢核');
    return;
  }
  await expect(body).toContainText('XGBoost');
  await expect(body).toContainText('LightGBM');
  await expect(body).toContainText((100*data.strength_evaluation.new.accuracy).toFixed(2)+'%');
  await body.locator('summary').click();
  await expect(body.locator('table')).toHaveCount(3);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2)).toBe(true);
});
