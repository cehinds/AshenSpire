// PLAYWRIGHT_MODULE=/path/to/playwright CHROME=/path/to/chrome node tests/service-portrait-placement.browser.mjs
// ASHEN_NO_ART=1 runs it without art packs: a portrait hidden because its art failed is then allowed.
// The Blacksmith and Merchant portraits stand below the top HUD bar and above
// the service panel (narrow), or beside it (wide). The narrow Merchant panel covers the band, so its
// portrait is not drawn there. A ?shot= boot, real layout.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { serve } from '../tools/serve.mjs';
const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT_MODULE || 'playwright');
const NO_ART = process.env.ASHEN_NO_ART === '1';
const server = await serve({ root: process.cwd(), port: 0, open: false, quiet: true });
const b = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/chromium', args: ['--no-sandbox'] });
try {
  for (const shot of ['blacksmith', 'shop']) {
    for (const [w, h] of [[360, 800], [390, 844], [1280, 800]]) {
      const p = await b.newPage({ viewport: { width: w, height: h }, reducedMotion: 'reduce' });
      await p.goto(`${server.url}index.html?shot=${shot}`, { waitUntil: 'load' });
      await p.waitForSelector('.service-portrait img', { state: 'attached' });
      await p.waitForTimeout(1500);
      const at = `${shot} ${w}x${h}`;
      const portrait = await p.evaluate(() =>
      {
        const figure = document.querySelector('.service-portrait');
        return {
          drawn: getComputedStyle(figure).display !== 'none',
          artFailed: figure.hidden,
        };
      });
      // The narrow Merchant panel covers the portrait's band; art that fails to load is hidden too.
      const narrowMerchant = w < 600 && shot === 'shop';
      if (narrowMerchant)
      {
        assert.equal(portrait.drawn, false, `${at}: narrow merchant portrait is hidden`);
      }
      if (!NO_ART)
      {
        assert.equal(portrait.artFailed, false, `${at}: default portrait art failed to load`);
      }
      if (!portrait.drawn)
      {
        assert.ok(portrait.artFailed || narrowMerchant, `${at}: portrait hidden without a reason`);
        await p.close();
        continue;
      }
      const m = await p.evaluate(() => {
        const r = (s) => document.querySelector(s).getBoundingClientRect();
        const hud = r('main > .shared-hud'), fig = r('.service-portrait'), frame = r('.shop-frame');
        return { hudBottom: hud.bottom, top: fig.top, bottom: fig.bottom, frameTop: frame.top, frameLeft: frame.left, right: fig.right, vh: innerHeight };
      });
      assert.ok(m.top >= m.hudBottom - 1, `${at}: portrait top ${m.top} under HUD bottom ${m.hudBottom}`);
      assert.ok(m.bottom <= m.vh + 1, `${at}: portrait bottom ${m.bottom} below viewport`);
      if (w < 600 && shot === 'blacksmith') assert.ok(m.bottom <= m.frameTop + 4, `${at}: portrait ${m.bottom} overlaps panel ${m.frameTop}`);
      await p.close();
    }
  }
  console.log('service-portrait-placement ok');
} finally { await b.close(); server.close?.(); }
process.exit(0);
