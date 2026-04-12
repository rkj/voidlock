import { test } from 'vitest';
import puppeteer from 'puppeteer';

test('Take screenshots of Equipment Screen', async () => {
    const browser = await puppeteer.launch();
    const page = await browser.newPage();
    await page.goto('http://localhost:5199');
    
    // Wait for the app to load
    await page.waitForSelector('#app');

    // Click on Custom Mode to get to squad selection
    await page.waitForSelector('#btn-menu-custom');
    await page.click('#btn-menu-custom');
    
    // Wait for the Equipment Screen to show
    await page.waitForSelector('#screen-equipment');
    await new Promise(r => setTimeout(r, 1000)); // Wait for render

    // Screenshot at 1024x768
    await page.setViewport({ width: 1024, height: 768 });
    await page.screenshot({ path: 'screenshots/voidlock-15t9y.1_after_1024x768.png' });
    
    // Screenshot at 400x800
    await page.setViewport({ width: 400, height: 800 });
    await page.screenshot({ path: 'screenshots/voidlock-15t9y.1_after_400x800.png' });

    await browser.close();
});
