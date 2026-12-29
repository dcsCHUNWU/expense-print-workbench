// Requires the generated demo and Playwright. Never select a personal directory.
const {chromium} = require('playwright');
const path = require('node:path');
const fs = require('node:fs');
const {pathToFileURL} = require('node:url');
const assert = require('node:assert/strict');
const out = path.resolve(__dirname, '../build');

(async () => {
  const browser = await chromium.launch({channel:process.argv[2] || 'chrome'});
  try {
    const ctx = await browser.newContext({offline:true, viewport:{width:1440,height:920}});
    const page = await ctx.newPage(), errors = [];
    page.setDefaultTimeout(40000);
    page.on('pageerror', error => errors.push(error.message));
    page.on('request', req => { if (/^https?:/.test(req.url())) errors.push('network'); });
    const el = id => page.locator('#'+id);
    const ready = () => page.waitForSelector('#export:enabled');
    const val = id => el(id).inputValue();
    const exportPDF = async count => {
      await ready();
      const [file] = await Promise.all([page.waitForEvent('download'), el('export').click()]);
      const bytes = fs.readFileSync(await file.path());
      assert.equal((bytes.toString('latin1').match(/\/Type\s*\/Page\b/g) || []).length, count);
      console.log('PDF pages', count);
    };
    await page.goto(pathToFileURL(path.join(out,'index.html')).href);
    await ready();
    await el('settings').click();
    await el('set_name').fill('示例甲');
    await el('save').click();
    const docs = ['01-form','02-proof','03-A','04-B','05-C'].map(k=>path.join(out,'demo',k+'.pdf'));
    await el('filePicker').setInputFiles(docs);
    await page.waitForSelector('#app:not([inert])');
    await ready();
    assert.equal(await val('amount'),'102.00');
    assert.equal(await val('count'),'3');
    await el('amount').fill('99.50');
    await el('count').fill('5');
    assert.equal(await el('upper').innerText(),'玖拾玖元伍角');
    await exportPDF(7);
    await el('two').click();
    await exportPDF(6);
    await page.locator('.doc .name').filter({hasText:'04-B'}).first().click();
    await el('only').click();
    await exportPDF(1);
    assert.equal(await val('count'),'5');
    assert.equal(await val('amount'),'99.50');
    assert.deepEqual(errors,[]);
    console.log('PASS: offline startup, recognition, manual totals, reprint, no HTTP requests');
  } finally {
    await browser.close();
  }
})().catch(e => { console.error(e); process.exitCode = 1; });
