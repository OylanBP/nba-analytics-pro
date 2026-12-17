const {test,expect}=require('@playwright/test');
test('public game room with snapshots',async({page})=>{
 test.setTimeout(85000);
 page.on('pageerror',e=>console.log('script error',e.message));
 page.on('requestfailed',r=>console.log('failure',r.url(),r.failure()?.errorText));
 page.on('response',r=>{if(/summary|scoreboard/.test(r.url()))console.log(r.status(),r.url())});
 page.on('console',m=>{if(m.type()==='error')console.log(m.text().slice(0,200))});
 await page.setViewportSize({width:390,height:844});
 await page.goto(process.env.TEST_BASE_URL,{waitUntil:'domcontentloaded'});
 await expect(page).toHaveTitle(/v6\.0/);
 await page.waitForFunction(()=>/ESPN|快照/.test(document.querySelector('#score-time')?.textContent));
 console.log(await page.locator('#score-time').innerText());
 await page.locator('.match .room-link').filter({hasText:'單場'}).first().click({timeout:20000});
 await page.waitForFunction(()=>!document.querySelector('#room-note').textContent.includes('正在讀取'));
 console.log(await page.locator('#game-room').innerText().then(s=>s.slice(0,130)));
 if(!await page.locator('#room-body table').count()){
   await page.locator('#room-refresh').click();
   await expect(page.locator('#room-body table')).toBeVisible({timeout:14000});
 }
 await page.locator('.room-tabs button').last().click();
 await expect(page.locator('.shot-map canvas')).toBeVisible();
 console.log(await page.locator('#room-title').innerText(),await page.locator('.shot-map h3').innerText());
 await page.locator('#room-close').click();
 await page.locator('#trained-model-rows .room-link').first().click({timeout:10000});
 await expect(page.locator('.room-score strong')).toHaveCount(2,{timeout:14000});
 console.log(await page.locator('.room-score').innerText());
});
