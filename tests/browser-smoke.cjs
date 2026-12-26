/* Browser regression tests use synthetic host services, never a real account. */
const { chromium } = require('playwright');
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const dir = path.resolve(__dirname, '../patches/src/main/resources/greatday8');
const output = path.resolve(__dirname, '../test-results');
fs.mkdirSync(output, { recursive: true });
const fixture = `<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1">
<style>:root{--ion-color-primary:#f68a22;--ion-color-primary-contrast:white;--gd-comp-color-bg-1:#f0f2f4;--gd-comp-color-bg-2:white;--ion-text-color:#292b33;--ion-color-medium:#757984}body{margin:0;font-family:Arial,sans-serif;background:#f0f2f4}h2,h3{font-size:72px!important}button{font-size:30px!important}input{font-size:38px!important}p{color:red!important}</style>
<script>
window.DikaFeatures=Object.fromEntries(['scheduler','reminders','sendGate','diagnostics'].map(k=>[k,new URLSearchParams(location.search).get(k)==='1']));
window.mode=new URLSearchParams(location.search).get('mode')||'online';
if(new URLSearchParams(location.search).get('theme')==='dark')document.documentElement.style.cssText='--gd-comp-color-bg-1:#30343c;--gd-comp-color-bg-2:#20242c;--ion-text-color:#f4f5f7;--ion-color-medium:#a8adb0;--ion-color-primary:#ff8000';
window._now=Date.parse('2026-11-05T23:59:50Z');Date.now=()=>window._now;
window.saved=[];window.calls=[];window.notifications=[];
window.Capacitor={nativePromise:async(p,m,o)=>{
 if(mode==='notify-blocked')return new Promise(()=>{});
 if(m==='getPending')return{notifications:[{id:7},...notifications]};
 if(m.includes('Permissions'))return{display:'granted'};
 if(m==='cancel'){notifications=notifications.filter(n=>!o.notifications.some(x=>x.id===n.id));return{}};
 if(m==='schedule'){notifications.push(...o.notifications);return{notifications:o.notifications}};
 return{};
}};
</script><script src="/core.js"></script><script src="/runtime.js"></script><script src="/ui.js"></script></head><body><app-root><main style="padding:20px"><h1>GreatDay test host</h1><app-home-profile><div class="list-box"><div class="list-section" tappable><div><div class="icon-box"></div><ion-label class="profile-label">Pengaturan akun</ion-label></div></div></div></app-home-profile></main></app-root>
<script>
if(mode!=='unbound'){
 window.network={isOnline:mode!=='offline',isOffline:mode==='offline'};
 window.machine={networkService:network,auth:{gdAuth:{id:'test-company',userId:'test-user'},companySetting:{offlineMode:true}},getAttendanceSetting:()=>({takePhoto:false}),recordAttendance:async flags=>{calls.push(flags);return{id:'record-'+calls.length,datetime:new Date(_now).toISOString(),geolocation:{latitude:1,longitude:2}}}};
 window.nav={deviceService:{isNative:true},responsiveService:{getIsMobile:()=>true},push:async(route,params)=>{
   window.lastRoute=route;
   const el=document.createElement('app-time-attendance-preview');el.textContent='Native preview fixture';document.querySelector('app-root').appendChild(el);
   const service={saveAttendanceToStorage:async params=>{saved.push(params);return saved}};
   const preview={params,attendanceMachineService:machine,attendanceSyncService:service,attendancePreviewService:{},disableBtnSaveAttendance:false,loadingGetBtn:true,showSaveAttendance:false,btnSave:false,isValidTime:true,saveAttendance:async()=>service.saveAttendanceToStorage(params)};
   DikaOffline.attachPreview(preview);
 }};
 DikaOffline.attachMachine(machine);DikaOffline.attachNavigation(nav);
}
</script></body></html>`;

(async () => {
  const server = http.createServer((req, res) => {
    const pathname = new URL(req.url, 'http://localhost').pathname;
    if (['/core.js', '/runtime.js', '/ui.js'].includes(pathname)) {
      res.setHeader('Content-Type', 'text/javascript; charset=utf-8'); res.end(fs.readFileSync(path.join(dir, pathname.slice(1))));
    } else { res.setHeader('Content-Type', 'text/html; charset=utf-8'); res.end(fixture); }
  }).listen(0, '127.0.0.1');
  await new Promise(resolve => server.once('listening', resolve));
  let browser;
  try {
    browser = await chromium.launch({ headless: true, ...(process.env.BROWSER_EXECUTABLE ? { executablePath: process.env.BROWSER_EXECUTABLE } : {}) });
    const base = `http://127.0.0.1:${server.address().port}`;
    const flags = 'scheduler=1&reminders=1&sendGate=1&diagnostics=1';
    for (const mode of ['online', 'offline']) {
      const context = await browser.newContext({ viewport: { width: 412, height: 820 }, timezoneId: 'Europe/London', locale: 'id-ID' });
      const page = await context.newPage(), errors = []; page.on('pageerror', error => errors.push(String(error)));
      await page.goto(`${base}/?mode=${mode}&${flags}`);
      // The only entry point is the row inside the profile menu.
      assert.equal(await page.locator('#dika-open').count(), 0);
      const entry = page.locator('app-home-profile [data-dika-entry]');
      assert.equal(await entry.count(), 1);
      await entry.click(); await page.waitForSelector('#dika-panel[data-open]');
      await page.fill('#dika-in', '08:00'); await page.fill('#dika-out', '21:30');
      await page.check('#dika-enabled'); await page.click('#dika-save');
      await page.waitForSelector('#dika-panel', { state: 'hidden' });
      await page.evaluate(() => { window._now = Date.parse('2026-11-06T00:01:10Z'); return DikaOffline.poll(); });
      await page.evaluate(() => DikaOffline.poll());
      assert.equal(await page.evaluate(() => calls[0].isOnline), mode === 'online');
      assert.equal(await page.evaluate(() => lastRoute.endsWith('-v2')), mode === 'online');
      assert.equal(await page.evaluate(() => saved.length), mode === 'online' ? 0 : 1);
      await page.evaluate(() => document.querySelectorAll('app-time-attendance-preview').forEach(el => el.remove()));
      if (mode === 'offline') {
        await page.evaluate(async () => {
          window.sent = [];
          window.sync = { baseStorage: { getGreatdayStorage: async () => saved },
            syncAttendanceOffline: async batch => { if (DikaOffline.syncGate(batch, sync)) sent.push(batch.length); } };
          await sync.syncAttendanceOffline(saved); await DikaOffline.refreshQueue(true);
        });
        await page.waitForSelector('#dika-panel[data-open]');
        assert.equal(await page.locator('#dika-send').isDisabled(), true);
        await page.evaluate(() => { network.isOnline = true; network.isOffline = false; return sync.syncAttendanceOffline(saved); });
        assert.deepEqual(await page.evaluate(() => sent), []);
        await page.evaluate(() => DikaOffline.render());
        await page.screenshot({ path: path.join(output, 'held.png') });
        await page.click('#dika-send');
        await page.waitForFunction(() => sent.length === 1);
      } else await entry.click();
      await page.locator('#dika-skip summary').click(); await page.click('#dika-skip-today');
      await page.waitForFunction(() => DikaOffline.settings().skipDates.includes('2026-11-06'));
      assert.equal(await page.locator('#dika-skip-list li').count(), 1);
      await page.screenshot({ path: path.join(output, `settings-${mode}.png`) });
      await page.locator('#dika-skip-list button').click();
      await page.waitForFunction(() => DikaOffline.settings().skipDates.length === 0);
      assert.deepEqual(errors, []);
      await context.close(); console.log(`PASS browser ${mode}: profile entry, schedule, attendance flow, skip date`);
    }
    for (let mask = 0; mask < 16; mask++) {
      const selected = ['scheduler','reminders','sendGate','diagnostics'].map((k,i)=>k+'='+((mask>>i)&1)).join('&');
      const context = await browser.newContext({ viewport: { width: 412, height: 820 } });
      const page = await context.newPage(), errors=[]; page.on('pageerror', e=>errors.push(String(e)));
      await page.goto(base+'/?mode=offline&'+selected); await page.click('[data-dika-entry]'); await page.waitForSelector('#dika-panel[data-open]');
      assert.equal(await page.locator('#dika-form').isVisible(), !!(mask & 3));
      assert.equal(await page.locator('#dika-export').count(), mask & 8 ? 1 : 0);
      assert.equal(await page.evaluate(()=>DikaOffline.syncGate([{id:'manual'}],{syncAttendanceOffline:async()=>{}})), !(mask & 4));
      assert.deepEqual(errors, []); await context.close();
    }
    console.log('PASS all 16 feature combinations');
    for (const theme of ['light', 'dark']) {
      const page = await browser.newPage();
      await page.goto(`${base}/?mode=offline&theme=${theme}&${flags}`); await page.click('[data-dika-entry]');
      const ratio = await page.locator('#dika-export').evaluate(button => {
        const ctx = document.createElement('canvas').getContext('2d');
        const light = color => {
          ctx.fillStyle = color; ctx.fillRect(0, 0, 1, 1);
          return [...ctx.getImageData(0, 0, 1, 1).data].slice(0, 3)
            .map(v => v / 255 <= .04045 ? v / 255 / 12.92 : ((v / 255 + .055) / 1.055) ** 2.4)
            .reduce((sum, v, i) => sum + v * [.2126, .7152, .0722][i], 0);
        };
        const ink = light(getComputedStyle(button).color), bg = light(getComputedStyle(button.closest('.card')).backgroundColor);
        return (Math.max(ink, bg) + .05) / (Math.min(ink, bg) + .05);
      });
      assert.ok(ratio >= 4.5, `${theme} button contrast ${ratio.toFixed(2)}`);
      console.log(`PASS ${theme} contrast ${ratio.toFixed(2)}`);
      await page.close();
    }
  } finally { await browser?.close(); server.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
