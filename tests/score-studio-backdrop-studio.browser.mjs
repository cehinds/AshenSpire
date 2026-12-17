// End-to-end Playwright browser test for Score Studio's Unity-style Combat Backdrop & Map Layer
// Studio (X:backdrops). Verifies opening via Well '+' menu, adding & drag-reordering layers,
// dropping a backdrop asset from the library onto the stack, toggling Fixed / Parallax / Loop
// Scroll & Rear / Foreground depth bands, adjusting viewport crop presets & dragging the camera
// frame on <canvas>, authoring Map Act/Seat/Node-Tag generation rules + live Node Simulator,
// saving to games/ashenspire/content/combatBackdropOverrides.json, jumping to Code, and Test Live in Combat.
import assert from 'node:assert/strict';
import { LaunchStudio, Pause } from './helpers/studio-playtest-driver.mjs';
import { Settings } from '../tools/workspace-dev/shared.mjs';

const STUDIO_PAGE = '/tools/score-studio/index.html';

async function run()
{
    const { server, browser } = await LaunchStudio();
    const page = await browser.newPage({ viewport: { width: 1440, height: 960 } });
    const errors = [];
    const saveCalls = [];
    page.on('pageerror', (err) =>
    {
        console.error('PAGEERROR:', err.message);
        errors.push(`pageerror: ${err.message}`);
    });
    await page.route('**/__content/file', async (route) =>
    {
        if (route.request().method() === 'PUT')
        {
            const body = route.request().postDataJSON();
            saveCalls.push(body);
            await route.fulfill({
                status: 200,
                contentType: 'application/json',
                body: JSON.stringify({ ok: true, path: body?.path || '' }),
            });
            return;
        }
        await route.continue();
    });

    try
    {
        await page.goto(`${server.origin}${STUDIO_PAGE}`, { waitUntil: 'domcontentloaded' });
        await page.waitForSelector(Settings.pages.readySelector, { timeout: 20000 });
        await Pause(400);

        // 1. Open Backdrop Studio via the Well '+' new-tab menu
        await page.locator('.well-strip button[aria-label*="New tab"], .well-strip button.well-new-tab').first().click();
        await page.waitForSelector('.menu .mi', { timeout: 5000 });
        await page.locator('.menu .mi', { hasText: 'Backdrop Studio' }).first().click();
        await page.waitForSelector('.bs-root', { timeout: 10000 });

        // 2. Add a new layer, toggle Motion Mode (Fixed -> Parallax -> Loop Scroll) & Depth Band (Foreground)
        const initialLayers = await page.locator('.bs-layer-row').count();
        assert.ok(initialLayers > 0, 'expected stock scene layers in Unity layer stack');
        await page.locator('.bs-col-left button', { hasText: '+ Layer' }).click();
        await page.waitForTimeout(150);
        assert.equal(await page.locator('.bs-layer-row').count(), initialLayers + 1, '+ Layer should append a layer');

        await page.locator('.bs-col-right button[data-bs-motion="fixed"]').click();
        await page.locator('.bs-col-right button[data-bs-motion="parallax"]').click();
        await page.locator('.bs-col-right button[data-bs-motion="loop"]').click();
        await page.locator('.bs-col-right button[data-bs-stack="foreground"]').click();
        await page.waitForTimeout(150);

        const speedXInput = page.locator('.bs-col-right input[aria-label="Loop Travel X (px)"]');
        await speedXInput.fill('320');
        await speedXInput.press('Enter');
        await speedXInput.blur();
        await page.waitForTimeout(150);

        const jsonAfterLayer = await page.locator('.bs-json-pre').textContent();
        assert.ok(jsonAfterLayer.includes('"motionMode": "loop"'), 'live JSON should reflect loop motion mode');
        assert.ok(jsonAfterLayer.includes('"stack": "foreground"'), 'live JSON should reflect foreground stack');
        assert.ok(jsonAfterLayer.includes('320'), 'live JSON should reflect loop travel speedX');

        // 3. Drag a Backdrop Asset card from the Asset Library onto the Layer Stack to add a layer
        const sampleAsset = await page.evaluate(() =>
        {
            const card = document.querySelector('.bs-asset-card[data-bs-asset]');
            return {
                asset: card?.getAttribute('data-bs-asset') || 'assets/fixture/sky.webp',
                label: card?.querySelector('.bs-asset-name')?.textContent || 'Sample Asset',
                role: 'backdrop',
            };
        });
        const layersBeforeDrop = await page.locator('.bs-layer-row').count();
        await page.evaluate((payload) =>
        {
            const list = document.querySelector('.bs-layer-list');
            const dt = new DataTransfer();
            dt.setData('application/x-studio-backdrop-asset', JSON.stringify(payload));
            list.dispatchEvent(new DragEvent('dragover', { bubbles: true, cancelable: true, dataTransfer: dt }));
            list.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: dt }));
        }, sampleAsset);
        await page.waitForTimeout(150);
        assert.equal(await page.locator('.bs-layer-row').count(), layersBeforeDrop + 1, 'dropping asset should add layer');

        // 4. Drag-reorder layer 0 onto layer 1 in the Unity Layer Stack
        const firstIdBefore = await page.locator('.bs-layer-row').first().getAttribute('data-bs-layer-id');
        await page.evaluate(() =>
        {
            const rows = document.querySelectorAll('.bs-layer-row');
            const dt = new DataTransfer();
            dt.setData('application/x-studio-backdrop-layer', '0');
            rows[1].dispatchEvent(new DragEvent('dragover', { bubbles: true, cancelable: true, dataTransfer: dt }));
            rows[1].dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: dt }));
        });
        await page.waitForTimeout(150);
        const secondIdAfter = await page.locator('.bs-layer-row').nth(1).getAttribute('data-bs-layer-id');
        assert.equal(secondIdAfter, firstIdBefore, 'dragging layer 0 onto slot 1 should reorder layers');

        // 5. Switch Viewport Preset to Mobile, drag the blue Camera Crop Frame on <canvas>, & adjust Floor Horizon
        await page.locator('.bs-toolbar button[data-bs-preset="mobile"]').click();
        await page.waitForTimeout(150);
        const canvas = page.locator('canvas.bs-stage-canvas');
        await canvas.scrollIntoViewIfNeeded();
        await page.waitForTimeout(100);
        const box = await canvas.boundingBox();
        assert.ok(box && box.width > 100, 'stage canvas should have visible dimensions');
        const jsonBeforeDrag = await page.locator('.bs-json-pre').textContent();
        await page.mouse.move(box.x + box.width * 0.5, box.y + box.height * 0.5);
        await page.mouse.down();
        await page.mouse.move(box.x + box.width * 0.5 + 36, box.y + box.height * 0.5, { steps: 5 });
        await page.mouse.up();
        await page.waitForTimeout(180);
        const jsonAfterDrag = await page.locator('.bs-json-pre').textContent();
        assert.notEqual(jsonAfterDrag, jsonBeforeDrag, 'dragging camera crop frame should update viewport.x in live JSON');

        const floorInput = page.locator('.bs-col-center input[aria-label="Floor Horizon %"]');
        await floorInput.fill('68');
        await floorInput.press('Enter');
        await floorInput.blur();
        await page.waitForTimeout(150);
        assert.ok((await page.locator('.bs-json-pre').textContent()).includes('"floorPercent": 68'), 'Floor Horizon % should update live JSON');

        // 6. Add a Map Act/Seat/Node-Tag Generation Rule, toggle Multi-Tag chips & + Extra Layer,
        //    verify live Node Simulator matches it with weighted % odds, and test V2 Stage Tools,
        //    Solo layer, A/B Stock Compare, Undo/Redo, and clickable Unsaved Diff modal
        await page.locator('.bs-col-center button', { hasText: '+ Rule' }).click();
        await page.waitForTimeout(150);
        const simBadge = await page.locator('.bs-sim-result .bs-badge').textContent();
        assert.ok(simBadge.includes('Matched Rule'), `expected simulator to resolve matched rule, got: ${simBadge}`);
        assert.ok((await page.locator('.bs-odds-list .bs-badge').count()) > 0, 'expected weighted % odds badge for matched rules');

        await page.locator('.bs-rule-card button', { hasText: '+ Extra Layer' }).first().click();
        await page.waitForTimeout(120);
        assert.ok(
            (await page.locator('.bs-json-pre').textContent()).includes('"extraLayers": ['),
            '+ Extra Layer should attach a foreground looping layer to the rule',
        );

        await page.locator('.bs-stage-bar button', { hasText: 'Multi-Aspect' }).click();
        await page.locator('.bs-stage-bar button', { hasText: '50% Seam Check' }).click();
        await page.locator('.bs-stage-bar button[data-bs-tool="moveLayer"]').click();
        await page.locator('.bs-stage-bar button[data-bs-tool="camera"]').click();
        await page.waitForTimeout(120);

        await page.locator('.bs-layer-row').first().locator('button', { hasText: 'S' }).click();
        await page.locator('.bs-layer-row').first().locator('button', { hasText: 'S' }).click();
        await page.waitForTimeout(100);

        await page.locator('.bs-toolbar button', { hasText: 'A/B Stock' }).click();
        await page.locator('.bs-toolbar button', { hasText: 'A/B Stock' }).click();
        await page.locator('.bs-toolbar button[title*="Undo"]').click();
        await page.locator('.bs-toolbar button[title*="Redo"]').click();
        await page.waitForTimeout(120);

        const unsavedBtn = page.locator('.bs-toolbar button', { hasText: 'Unsaved' });
        assert.ok(await unsavedBtn.isVisible(), 'Unsaved diff badge should be visible after edits');
        await unsavedBtn.click();
        await page.waitForSelector('dialog.bs-diff-dialog[open]', { timeout: 5000 });
        assert.ok((await page.locator('.bs-diff-row').count()) > 0, 'Unsaved diff dialog should list changed entries');
        await page.locator('dialog.bs-diff-dialog button', { hasText: 'Close' }).first().click();
        await page.waitForTimeout(120);

        if (process.env.BS_SHOT)
        {
            await page.screenshot({ path: process.env.BS_SHOT, fullPage: false });
        }

        // 7. Save JSON -> verify PUT /__content/file targets games/ashenspire/content/combatBackdropOverrides.json
        await page.locator('.bs-toolbar button', { hasText: 'Save JSON' }).click();
        await page.waitForTimeout(250);
        assert.ok(
            saveCalls.some((c) => c?.path === 'games/ashenspire/content/combatBackdropOverrides.json' && typeof c?.text === 'string'),
            'Save JSON should write games/ashenspire/content/combatBackdropOverrides.json',
        );

        // 8. Click View JSON -> Code pane opens cleanly
        await page.locator('.bs-toolbar button', { hasText: 'View JSON' }).click();
        await page.waitForSelector('.code-editor, .code-tab', { timeout: 8000 });

        // 9. Switch back to Backdrop Studio & launch Test Live in Combat
        await page.locator('.well-tab', { hasText: 'Backdrop Studio' }).first().click();
        await page.waitForSelector('.bs-root', { timeout: 5000 });
        await page.locator('.bs-toolbar button', { hasText: 'Test Live in Combat' }).click();
        await page.waitForTimeout(300);
        const sessionBackdrops = await page.evaluate(() => window.sessionStorage.getItem('studioLiveBackdrops'));
        assert.ok(sessionBackdrops && sessionBackdrops.includes('"floorPercent":68'), 'Test Live in Combat should publish live backdrop overrides to sessionStorage');

        assert.deepEqual(errors, [], `unexpected browser errors:\n${errors.join('\n')}`);
        console.log('PASS Backdrop & Map Layer Studio E2E: layers, loop/fixed/parallax, drag-drop, camera crop, seat/tag rules, JSON save & live combat verified.');
    }
    finally
    {
        await browser.close();
        server.stop();
    }
}

run().catch((err) =>
{
    console.error(err);
    process.exit(1);
});
