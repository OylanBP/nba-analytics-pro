const {test,expect}=require('@playwright/test');
test('public game room',async({page})=>{
 test.setTimeout(85000);
 await page.setViewportSize({width:390,height:844});
 await page.goto(process.env.TEST_BASE_URL,{waitUntil:'domcontentloaded'});
 await expect(page).toHaveTitle(/v6\.0/);
 await page.locator('.match .room-link').filter({hasText:'單場'}).first().click({timeout:20000});
 await expect(page.locator('#room-body table')).toBeVisible({timeout:14000});
 await page.locator('.room-tabs button').last().click();
 await expect(page.locator('.shot-map canvas')).toBeVisible();
 console.log(await page.locator('#room-title').innerText(),await page.locator('.shot-map h3').innerText());
 await page.locator('#room-close').click();
 await page.locator('#trained-model-rows .room-link').first().click({timeout:10000});
 await expect(page.locator('.room-score strong')).toHaveCount(2,{timeout:14000});
 console.log(await page.locator('.room-score').innerText());
});
