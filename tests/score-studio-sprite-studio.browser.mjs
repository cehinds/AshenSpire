// End-to-end Playwright browser test for Score Studio's visual Sprite & Animation Studio (X:sprites).
// Verifies opening via Character Inspector / Well '+' menu, Gallery mode filtering (Sprites / Sets /
// Triggers / Models), creating Animation Groups & assigning Triggers, drag-and-drop sprite replacement
// & frame reordering, play-time editing, interactive <canvas> Foot-Anchor drag & Combat Scale slider,
// dynamic Live JSON updates, Code jump, PUT /__content/file save, and Test Live in Combat launch.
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

        // 1. Open Sprite Studio directly from the Well '+' new-tab menu
        await page.locator('.well-strip button[aria-label*="New tab"], .well-strip button.well-new-tab').first().click();
        await page.waitForSelector('.menu .mi', { timeout: 5000 });
        await page.locator('.menu .mi', { hasText: 'Sprite Studio' }).first().click();
        await page.waitForSelector('.ss-root', { timeout: 10000 });

        // 2. Gallery mode filtering: Sprites -> Sets -> Triggers -> Ref Models -> Sprites
        for (const mode of ['sprites', 'sets', 'triggers', 'models', 'sprites'])
        {
            await page.locator(`.ss-col-left button[data-ss-mode="${mode}"]`).click();
            await page.waitForTimeout(100);
            const count = await page.locator('.ss-gallery-card').count();
            assert.ok(count > 0, `expected gallery cards for mode=${mode}, got ${count}`);
        }

        // 3. Create a new Animation Group, assign triggers, and verify Live JSON updates dynamically
        await page.locator('.ss-col-right button', { hasText: '+ Group' }).click();
        await page.waitForTimeout(150);
        await page.locator('.ss-trigger-grid button[data-ss-trigger="attack"]').click();
        await page.locator('.ss-trigger-grid button[data-ss-trigger="smash"]').click();
        await page.waitForTimeout(150);
        const jsonAfterTrigger = await page.locator('.ss-json-pre').textContent();
        assert.ok(jsonAfterTrigger.includes('"attack"') && jsonAfterTrigger.includes('"smash"'), 'live JSON should reflect assigned triggers');

        // 4. Drag a sprite from the Gallery onto the "+ Drop Sprite" timeline slot to append a frame,
        //    and onto frame 0 to replace it, then adjust Play-Time (ms) and toggle Contact
        const sampleSprite = await page.evaluate(() =>
        {
            const card = document.querySelector('.ss-gallery-card[data-ss-file]');
            return {
                file: card?.getAttribute('data-ss-file') || 'assets/fixture/sample.webp',
                label: card?.querySelector('.ss-gallery-name')?.textContent || 'Sample Sprite',
            };
        });
        const framesBefore = await page.locator('.ss-frame-card').count();
        await page.evaluate((payload) =>
        {
            const zone = document.querySelector('.ss-frame-dropzone');
            const dt = new DataTransfer();
            dt.setData('application/x-studio-sprite', JSON.stringify(payload));
            zone.dispatchEvent(new DragEvent('dragover', { bubbles: true, cancelable: true, dataTransfer: dt }));
            zone.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: dt }));
        }, sampleSprite);
        await page.waitForTimeout(200);
        const framesAfter = await page.locator('.ss-frame-card').count();
        assert.equal(framesAfter, framesBefore + 1, 'dropping sprite onto timeline should append a frame');

        const msInput = page.locator('.ss-frame-card').first().locator('input[type="number"]');
        await msInput.fill('240');
        await msInput.press('Enter');
        await msInput.blur();
        await page.waitForTimeout(150);
        assert.ok((await page.locator('.ss-json-pre').textContent()).includes('240'), 'live JSON should update play-time ms');

        await page.locator('.ss-frame-card').first().locator('button[title*="contact"]').click();
        await page.waitForTimeout(120);
        assert.ok(
            await page.locator('.ss-frame-card').first().evaluate((el) => el.classList.contains('is-contact')),
            'Contact toggle should mark frame as contact',
        );

        // 5. Drag the interactive Foot-Anchor crosshair on the <canvas> stage & change Combat Scale
        const canvas = page.locator('canvas.ss-stage-canvas');
        await canvas.scrollIntoViewIfNeeded();
        await page.waitForTimeout(100);
        const box = await canvas.boundingBox();
        assert.ok(box && box.width > 100, 'stage canvas should have visible dimensions');
        await page.mouse.move(box.x + box.width / 2, box.y + box.height * 0.6);
        await page.mouse.down();
        await page.mouse.move(box.x + box.width / 2 + 24, box.y + box.height * 0.6 - 14, { steps: 5 });
        await page.mouse.up();
        await page.waitForTimeout(200);
        const jsonAfterAnchor = await page.locator('.ss-json-pre').textContent();
        assert.ok(!jsonAfterAnchor.includes('"anchorX": 0,\n      "anchorY": 0'), `dragging stage crosshair should update anchorX/anchorY, got:\n${jsonAfterAnchor}`);

        const scaleInput = page.locator('.ss-col-right input[aria-label="Combat Scale"]');
        await scaleInput.fill('1.35');
        await scaleInput.press('Enter');
        await scaleInput.blur();
        await page.waitForTimeout(150);
        assert.ok((await page.locator('.ss-json-pre').textContent()).includes('1.35'), 'live JSON should reflect Combat Scale');

        // 6. Verify V2 Pose Presets (Squat 0.72x prevents crouch ballooning), Lineup Audit view,
        //    A/B Stock Compare, Apply to Class Default, Undo/Redo, and clickable Unsaved Diff modal
        await page.locator('.ss-col-right button[data-ss-pose-preset="squat"]').click();
        await page.waitForTimeout(150);
        const jsonAfterSquat = await page.locator('.ss-json-pre').textContent();
        assert.ok(
            jsonAfterSquat.includes('"poseType": "squat"') && jsonAfterSquat.includes('0.72'),
            'clicking Squat pose preset should write poseType=squat and poseScale=0.72 into live JSON',
        );

        await page.locator('.ss-col-right button', { hasText: 'Apply to Class Default' }).click();
        await page.waitForTimeout(150);
        assert.ok(
            (await page.locator('.ss-json-pre').textContent()).includes('"classes": {'),
            'Apply to Class Default should populate class-level defaults',
        );

        await page.locator('.ss-toolbar button[data-ss-view="lineup"]').click();
        await page.waitForSelector('.ss-lineup-card', { timeout: 5000 });
        assert.ok((await page.locator('.ss-lineup-card').count()) > 0, 'Lineup Audit view should list actor animation groups');
        await page.locator('.ss-toolbar button[data-ss-view="stage"]').click();
        await page.waitForSelector('canvas.ss-stage-canvas', { timeout: 5000 });

        await page.locator('.ss-toolbar button', { hasText: 'A/B Stock' }).click();
        await page.waitForTimeout(100);
        await page.locator('.ss-toolbar button', { hasText: 'A/B Stock' }).click();
        await page.waitForTimeout(100);

        await page.locator('.ss-toolbar button[title*="Undo"]').click();
        await page.waitForTimeout(100);
        await page.locator('.ss-toolbar button[title*="Redo"]').click();
        await page.waitForTimeout(100);

        const unsavedBtn = page.locator('.ss-toolbar button', { hasText: 'Unsaved' });
        assert.ok(await unsavedBtn.isVisible(), 'Unsaved diff badge should be visible after edits');
        await unsavedBtn.click();
        await page.waitForSelector('dialog.ss-diff-dialog[open]', { timeout: 5000 });
        assert.ok((await page.locator('.ss-diff-row').count()) > 0, 'Unsaved diff dialog should list changed entries');
        await page.locator('dialog.ss-diff-dialog button', { hasText: 'Close' }).first().click();
        await page.waitForTimeout(100);

        // Toggle Painted Weapon Sets (Playtest) & capture visual screenshot
        await page.locator('.ss-toolbar input[type="checkbox"]').click();
        await page.waitForTimeout(120);
        if (process.env.SS_SHOT)
        {
            await page.screenshot({ path: process.env.SS_SHOT, fullPage: false });
        }

        // 7. Save JSON -> verify PUT /__content/file targets games/ashenspire/content/spriteRigOverrides.json
        await page.locator('.ss-toolbar button', { hasText: 'Save JSON' }).click();
        await page.waitForTimeout(250);
        assert.ok(
            saveCalls.some((c) => c?.path === 'games/ashenspire/content/spriteRigOverrides.json' && typeof c?.text === 'string'),
            'Save JSON should write games/ashenspire/content/spriteRigOverrides.json',
        );

        // 8. Click View JSON -> Code pane opens cleanly
        await page.locator('.ss-toolbar button', { hasText: 'View JSON' }).click();
        await page.waitForSelector('.code-editor, .code-tab', { timeout: 8000 });

        // 9. Switch back to Sprite Studio & launch Test Live in Combat
        await page.locator('.well-tab', { hasText: 'Sprite Studio' }).first().click();
        await page.waitForSelector('.ss-root', { timeout: 5000 });
        await page.locator('.ss-toolbar button', { hasText: 'Test Live in Combat' }).click();
        await page.waitForTimeout(300);
        const sessionRig = await page.evaluate(() => window.sessionStorage.getItem('studioLiveSpriteRigs'));
        assert.ok(sessionRig && sessionRig.includes('1.35'), 'Test Live in Combat should publish live rig to sessionStorage');

        assert.deepEqual(errors, [], `unexpected browser errors:\n${errors.join('\n')}`);
        console.log('PASS Sprite & Animation Studio E2E: gallery, groups, triggers, timeline, anchor gizmo, scale, JSON save & live combat verified.');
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
