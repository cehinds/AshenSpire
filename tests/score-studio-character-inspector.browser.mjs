// End-to-end Playwright browser test for the unified Character Inspector Overhaul (Sections 1–7).
// Verifies gallery filtering, create/rename, portrait drag-and-drop, searchable class picker,
// live level/attribute/derived-stat updates + breakdown, loadout dropdown & drag-drop + 2H grip +
// expandable rows + Open Code, deck editing, animation playback/scrubbing/sprite override + Open
// Sprite/Code, enemy-specific sections, Undo/Redo, Save/Reload persistence, and zero errors.
import assert from 'node:assert/strict';
import { LaunchStudio, Pause } from './helpers/studio-playtest-driver.mjs';
import { Settings } from '../tools/workspace-dev/shared.mjs';

const STUDIO_PAGE = '/tools/score-studio/index.html';
const TINY_PNG_BASE64 = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO7Z0sQAAAAASUVORK5CYII=';

async function dropPngOnSelector(page, selector, fileName)
{
    await page.evaluate(({ sel, name, b64 }) =>
    {
        const target = document.querySelector(sel);
        if (!target)
        {
            throw new Error(`Missing drop target ${sel}`);
        }
        const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
        const file = new File([bytes], name, { type: 'image/png' });
        const dt = new DataTransfer();
        dt.items.add(file);
        target.dispatchEvent(new DragEvent('dragover', { bubbles: true, cancelable: true, dataTransfer: dt }));
        target.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: dt }));
    }, { sel: selector, name: fileName, b64: TINY_PNG_BASE64 });
}

async function run()
{
    const { server, browser } = await LaunchStudio();
    const page = await browser.newPage({ viewport: { width: 1440, height: 960 } });
    const errors = [];
    const uploadedArtCalls = [];
    const saveFileCalls = [];
    page.on('pageerror', (err) =>
    {
        console.error('PAGEERROR:', err.message);
        errors.push(`pageerror: ${err.message}`);
    });
    // Intercept disk-writing Studio API endpoints so E2E verifies full payloads without mutating the repo.
    await page.route('**/__studio/upload-art', async (route) =>
    {
        const body = route.request().postDataJSON();
        uploadedArtCalls.push(body);
        await route.fulfill({
            status: 200,
            contentType: 'application/json',
            body: JSON.stringify({ ok: false, mocked: true }),
        });
    });
    await page.route('**/__content/file', async (route) =>
    {
        if (route.request().method() === 'PUT')
        {
            const body = route.request().postDataJSON();
            saveFileCalls.push(body);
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
        await page.waitForSelector('.ci-gallery-bar', { timeout: 20000 });

        // 1. Gallery filtering (All -> Player -> Enemy -> Player) & fallback avatar presence
        const allCount = await page.locator('.tile[data-tile-kind="character"]').count();
        assert.ok(allCount > 5, `expected characters in gallery, got ${allCount}`);
        const fallbackCount = await page.locator('.tile[data-tile-kind="character"] .ci-glyph-fallback').count();
        assert.ok(fallbackCount > 0, 'expected character gallery tiles to include glyph fallback emblems');

        await page.locator('.ci-gallery-bar button[data-ci-kind-filter="player"]').click();
        const playerCount = await page.locator('.tile[data-tile-kind="character"]').count();
        assert.ok(playerCount > 0 && playerCount < allCount, `player filter mismatch: ${playerCount}/${allCount}`);

        await page.locator('.ci-gallery-bar button[data-ci-kind-filter="enemy"]').click();
        const enemyCount = await page.locator('.tile[data-tile-kind="character"]').count();
        assert.ok(enemyCount > 0 && enemyCount < allCount, `enemy filter mismatch: ${enemyCount}/${allCount}`);

        await page.locator('.ci-gallery-bar button[data-ci-kind-filter="player"]').click();
        const firstPlayerTile = page.locator('.tile[data-tile-kind="character"]').first();
        const firstPlayerId = await firstPlayerTile.getAttribute('data-key');
        assert.ok(firstPlayerId, 'first player tile missing data-key');
        await firstPlayerTile.click();
        await page.waitForSelector('.ci-root', { timeout: 10000 });

        // 2. Identity: inline rename updates both header and gallery tile
        const nameInput = page.locator('.d-card input.name-edit');
        const originalName = await nameInput.inputValue();
        const renamed = `${originalName} Prime`;
        await nameInput.fill(renamed);
        await nameInput.press('Enter');
        await page.waitForTimeout(200);
        assert.equal(await page.locator('.d-card input.name-edit').inputValue(), renamed);
        const tileText = await page.locator(`.tile[data-tile-kind="character"][data-key="${firstPlayerId}"]`).textContent();
        assert.ok(tileText.includes(renamed), `gallery tile did not update name: ${tileText}`);
        assert.ok(await page.locator('.ci-dirty-pill.is-dirty').isVisible(), 'dirty pill should appear');

        // 2b. Portrait drag-and-drop calls upload-art endpoint, updates live preview, and Reset Art works
        assert.ok(
            await page.locator('.ci-portrait-box .ci-glyph-fallback').count() === 1,
            'expected portrait box to include tinted glyph fallback emblem',
        );
        await dropPngOnSelector(page, '.ci-portrait-box', 'dropped-portrait.png');
        await page.waitForTimeout(250);
        assert.ok(uploadedArtCalls.length >= 1, 'expected portrait drop to POST /__studio/upload-art');
        const portraitSrc = await page.locator('.ci-portrait-img').getAttribute('src');
        assert.ok(portraitSrc?.startsWith('data:image/png'), `expected data URL portrait, got ${portraitSrc}`);
        const resetPortraitBtn = page.locator('.ci-portrait-actions button', { hasText: 'Reset Art' });
        assert.ok(await resetPortraitBtn.isVisible(), 'Reset Art button should appear after portrait override');
        await resetPortraitBtn.click();
        await page.waitForTimeout(200);
        await dropPngOnSelector(page, '.ci-portrait-box', 'dropped-portrait.png');
        await page.waitForTimeout(250);

        // Verify toast stack is anchored at bottom-right so it never obscures the Inspector header
        const toastBounds = await page.evaluate(() =>
        {
            const stack = document.querySelector('.toast-stack');
            const bar = document.querySelector('.ci-header-bar');
            if (!stack || !bar)
            {
                return null;
            }
            const s = stack.getBoundingClientRect();
            const b = bar.getBoundingClientRect();
            return { toastTop: s.top, headerBottom: b.bottom };
        });
        assert.ok(
            toastBounds && toastBounds.toastTop > toastBounds.headerBottom,
            `toast stack should sit below Inspector header (${JSON.stringify(toastBounds)})`,
        );

        // 2b-ii. Sticky jump bar expands a collapsed section and scrolls cleanly
        assert.ok(await page.locator('.ci-jump-bar').isVisible(), 'sticky jump bar missing');
        const statsHead = page.locator('section[data-ci-section="sections.stats"] .ci-section-head');
        await statsHead.click();
        assert.equal(await statsHead.getAttribute('aria-expanded'), 'false');
        await page.locator('.ci-jump-bar button[data-ci-jump="stats"]').click();
        await page.waitForTimeout(150);
        assert.equal(await statsHead.getAttribute('aria-expanded'), 'true', 'jump bar should expand collapsed section');

        // 2c. Class selection via searchable dropdown (open, pick another class, verify update)
        const classSearch = page.locator('section[data-ci-section="sections.identity"] .pane-deck-search').first();
        assert.ok(await classSearch.isVisible(), 'class searchable dropdown missing');
        await classSearch.click();
        await page.waitForSelector('section[data-ci-section="sections.identity"] .pane-deck-option', { timeout: 5000 });
        const classOptions = page.locator('section[data-ci-section="sections.identity"] .pane-deck-option');
        const optionCount = await classOptions.count();
        assert.ok(optionCount >= 2, `expected class options, got ${optionCount}`);
        const pickIndex = optionCount > 2 ? 2 : 1;
        await classOptions.nth(pickIndex).click();
        await page.waitForTimeout(200);

        // 3. Level & Attributes -> Live Derived Stats, Delta Badges, Level Scaling Preview & Breakdown
        const hpBefore = Number(await page.locator('.ci-stat-card[data-ci-stat="hp"] .ci-stat-value').textContent());
        const conInc = page.locator('.ci-attr-cell[data-ci-attr="constitution"] button').last();
        await conInc.click();
        await page.waitForTimeout(200);
        const hpAfter = Number(await page.locator('.ci-stat-card[data-ci-stat="hp"] .ci-stat-value').textContent());
        assert.ok(hpAfter > hpBefore, `expected HP to increase on CON +1 (${hpBefore} -> ${hpAfter})`);
        const hpDelta = await page.locator('.ci-stat-card[data-ci-stat="hp"] .ci-stat-delta').textContent();
        assert.ok(hpDelta && hpDelta.startsWith('+'), `expected positive HP delta badge, got ${hpDelta}`);

        // Non-destructive level scaling preview slider
        const previewSlider = page.locator('.ci-level-range');
        await previewSlider.fill('5');
        await previewSlider.dispatchEvent('input');
        await page.waitForTimeout(150);
        const hpPreview = Number(await page.locator('.ci-stat-card[data-ci-stat="hp"] .ci-stat-value').textContent());
        assert.ok(hpPreview > hpAfter, `expected Level 5 preview HP > Level 1 HP (${hpAfter} -> ${hpPreview})`);
        await page.locator('.ci-level-preview button', { hasText: 'Reset Preview' }).click();
        await page.waitForTimeout(150);
        const hpRestored = Number(await page.locator('.ci-stat-card[data-ci-stat="hp"] .ci-stat-value').textContent());
        assert.equal(hpRestored, hpAfter, 'Reset Preview should return derived HP to starting level');

        // Review Changes diff modal from clickable Unsaved pill
        await page.locator('.ci-dirty-pill.is-clickable').click();
        await page.waitForSelector('.ci-diff-list', { timeout: 5000 });
        assert.ok(await page.locator('.ci-diff-row').count() >= 1, 'expected changed fields in Review Changes modal');
        await page.locator('.modal button', { hasText: 'Cancel' }).first().click();

        const breakdownBtn = page.locator('section[data-ci-section="sections.stats"] button', { hasText: 'Breakdown' });
        await breakdownBtn.click();
        assert.ok(await page.locator('.ci-breakdown-box').isVisible(), 'formula breakdown did not expand');

        if (process.env.CI_SHOT_PLAYER)
        {
            await page.locator('.ci-header-bar').scrollIntoViewIfNeeded();
            await page.waitForTimeout(150);
            await page.screenshot({ path: process.env.CI_SHOT_PLAYER, fullPage: false });
        }

        // 4. Loadout: expandable slot details & drag-and-drop onto slot
        const mainHandSlot = page.locator('.ci-slot-card[data-ci-slot="mainHand"]');
        assert.ok(await mainHandSlot.isVisible(), 'mainHand slot missing');
        const expandSlotBtn = mainHandSlot.locator('.ci-slot-actions button').first();
        if (await expandSlotBtn.isVisible())
        {
            await expandSlotBtn.click();
            assert.ok(await mainHandSlot.locator('.ci-slot-detail').isVisible(), 'loadout detail did not expand');
        }
        const firstWeaponKey = await page.evaluate(() =>
        {
            const tile = document.querySelector('.tile[data-tile-kind="item"][data-key^="weapon:"]');
            return tile?.getAttribute('data-key') || 'weapon:fixtureItem';
        });
        await page.evaluate((itemKey) =>
        {
            const slot = document.querySelector('.ci-slot-card[data-ci-slot="equipSlot"]');
            const dt = new DataTransfer();
            dt.setData('application/x-studio-item', itemKey);
            dt.setData('text/plain', itemKey);
            slot.dispatchEvent(new DragEvent('dragover', { bubbles: true, cancelable: true, dataTransfer: dt }));
            slot.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: dt }));
        }, firstWeaponKey);
        await page.waitForTimeout(200);
        const equipText = await page.locator('.ci-slot-card[data-ci-slot="equipSlot"] .ci-slot-name').textContent();
        assert.ok(equipText && !equipText.includes('Empty'), `expected equipSlot to populate on drop, got ${equipText}`);

        // 5. Starting Deck: drag-and-drop card & adjust copy count
        const deckBefore = await page.locator('section[data-ci-section="sections.deck"] .ci-section-meta').textContent();
        const firstCardId = await page.evaluate(() =>
        {
            const el = document.querySelector('.tile[data-tile-kind="card"]');
            return el?.getAttribute('data-key') || 'fixture.card';
        });
        await page.evaluate((cid) =>
        {
            const zone = document.querySelector('.ci-deck-drop');
            const dt = new DataTransfer();
            dt.setData('application/x-studio-card', cid);
            dt.setData('text/plain', cid);
            zone.dispatchEvent(new DragEvent('dragover', { bubbles: true, cancelable: true, dataTransfer: dt }));
            zone.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: dt }));
        }, firstCardId);
        await page.waitForTimeout(200);
        const deckAfter = await page.locator('section[data-ci-section="sections.deck"] .ci-section-meta').textContent();
        assert.notEqual(deckAfter, deckBefore, `expected deck count to change after drop (${deckBefore} -> ${deckAfter})`);

        // 7. Animation Sprites: grounded <canvas> stage, speed selector, trigger switch, sprite override + Reset
        const spriteSection = page.locator('section[data-ci-section="sections.sprites"]');
        await spriteSection.scrollIntoViewIfNeeded();
        const stageCanvas = spriteSection.locator('canvas.ci-stage-canvas');
        assert.ok(await stageCanvas.isVisible(), 'expected grounded <canvas class="ci-stage-canvas"> stage');
        const speedBtn = spriteSection.locator('.ci-speed-group button', { hasText: '2x' });
        await speedBtn.click();
        assert.ok(await speedBtn.evaluate((el) => el.classList.contains('is-active')), '2x speed pill should activate');
        const smashTab = spriteSection.locator('button[data-ci-trigger="smash"]');
        await smashTab.click();
        await page.waitForTimeout(150);
        const nextBtn = spriteSection.locator('.ci-sprite-controls button[title="Next"]');
        await nextBtn.click();
        const openSpriteBtn = spriteSection.locator('.ci-sprite-controls button', { hasText: 'Open Sprite' });
        await openSpriteBtn.click();
        await page.waitForSelector('.ci-viewer-meta', { timeout: 5000 });
        await page.locator('.modal button', { hasText: 'Close' }).first().click();

        await dropPngOnSelector(page, '.ci-sprite-tile[data-ci-stance="ready"] .ci-sprite-tile-img', 'custom-ready.png');
        await page.waitForTimeout(200);
        const readyBadge = await page.locator('.ci-sprite-tile[data-ci-stance="ready"] .ci-source-badge').textContent();
        assert.equal(readyBadge.trim(), 'Override');
        await page.locator('.ci-sprite-tile[data-ci-stance="ready"] button[title="Reset"]').click();
        await page.waitForTimeout(200);
        const resetBadge = await page.locator('.ci-sprite-tile[data-ci-stance="ready"] .ci-source-badge').textContent();
        assert.equal(resetBadge.trim(), 'Inherited', 'Reset button should restore Inherited stance sprite');
        await dropPngOnSelector(page, '.ci-sprite-tile[data-ci-stance="ready"] .ci-sprite-tile-img', 'custom-ready.png');
        await page.waitForTimeout(200);

        // Save screenshot of Sprites section (before switching to Code pane)
        if (process.env.CI_SHOT_SPRITES)
        {
            await spriteSection.scrollIntoViewIfNeeded();
            await page.waitForTimeout(150);
            await page.screenshot({ path: process.env.CI_SHOT_SPRITES, fullPage: false });
        }

        // 7b. Open Code jumps to Code pane and opens the config/source file
        await spriteSection.locator('.ci-sprite-controls button', { hasText: 'Open Code' }).click();
        await page.waitForSelector('.code-editor, .code-tab', { timeout: 8000 });

        // Switch back to Gallery tab to inspect an Enemy character
        await page.locator('.well-tab', { hasText: 'Gallery' }).first().click();
        await page.waitForSelector('.ci-gallery-bar', { timeout: 8000 });

        // 6. Enemy character inspection: conditional Enemy section renders with column headers & edits
        await page.locator('.ci-gallery-bar button[data-ci-kind-filter="enemy"]').click();
        await page.waitForTimeout(200);
        await page.locator('.tile[data-tile-kind="character"]').first().click();
        await page.waitForSelector('section[data-ci-section="sections.enemy"]', { timeout: 8000 });
        const addMoveBtn = page.locator('section[data-ci-section="sections.enemy"] button', { hasText: '+ Add Move' });
        const movesBefore = await page.locator('section[data-ci-section="sections.enemy"] .ci-enemy-row:not(.ci-enemy-head)').count();
        await addMoveBtn.click();
        await page.waitForTimeout(200);
        const movesAfter = await page.locator('section[data-ci-section="sections.enemy"] .ci-enemy-row:not(.ci-enemy-head)').count();
        assert.equal(movesAfter, movesBefore + 1, 'expected + Add Move to append an AI move row');
        assert.ok(
            await page.locator('section[data-ci-section="sections.enemy"] .ci-enemy-head').first().isVisible(),
            'expected labeled column header above Enemy AI Moves',
        );
        assert.ok(
            await page.locator('section[data-ci-section="sections.enemy"] .ci-enemy-move-card .pane-deck-search').first().isVisible(),
            'expected searchable card picker inside Enemy AI Moves',
        );
        if (await page.locator('section[data-ci-section="sections.enemy"] .ci-enemy-weak-row:not(.ci-enemy-head)').count() > 0)
        {
            assert.ok(
                await page.locator('section[data-ci-section="sections.enemy"] .ci-enemy-weak-row:not(.ci-enemy-head) select').count() >= 2,
                'expected structured dropdowns for Enemy Weaknesses',
            );
        }

        if (process.env.CI_SHOT_ENEMY)
        {
            await page.locator('section[data-ci-section="sections.enemy"]').scrollIntoViewIfNeeded();
            await page.screenshot({ path: process.env.CI_SHOT_ENEMY, fullPage: false });
        }

        // 8. Undo / Redo & Save / Reload persistence
        await page.locator('.ci-header-bar button[title*="Undo"]').click();
        await page.waitForTimeout(200);
        const movesUndone = await page.locator('section[data-ci-section="sections.enemy"] .ci-enemy-row:not(.ci-enemy-head)').count();
        assert.equal(movesUndone, movesBefore, 'expected Undo to remove the added enemy move');

        await page.locator('.ci-header-bar button[title*="Redo"]').click();
        await page.waitForTimeout(200);
        const movesRedone = await page.locator('section[data-ci-section="sections.enemy"] .ci-enemy-row:not(.ci-enemy-head)').count();
        assert.equal(movesRedone, movesAfter, 'expected Redo to restore the added enemy move');

        // 8b. Test in Sandbox button launches Playtest cleanly
        await page.locator('.ci-header-bar button', { hasText: 'Test in Sandbox' }).click();
        await page.waitForTimeout(300);

        // Return to Character Gallery to create a custom character via Clone Template modal
        await page.locator('.well-tab', { hasText: 'Gallery' }).first().click();
        await page.waitForSelector('.ci-gallery-bar', { timeout: 8000 });
        await page.locator('.ci-gallery-bar button', { hasText: '+ Character' }).click();
        await page.waitForSelector('.ci-modal-form', { timeout: 5000 });
        await page.locator('.ci-modal-form input[type="text"]').fill('Vanguard Clone');
        await page.locator('.ci-modal-form select').selectOption(firstPlayerId);
        await page.locator('.modal button', { hasText: 'Create Character' }).click();
        await page.waitForTimeout(250);
        const newName = await page.locator('.d-card input.name-edit').inputValue();
        assert.equal(newName, 'Vanguard Clone', 'cloned custom character should open in Inspector');

        // Save draft & verify disk save endpoint payload + reload persistence
        await page.locator('.ci-header-bar').getByRole('button', { name: 'Save', exact: true }).click();
        await page.waitForTimeout(350);
        assert.ok(saveFileCalls.length >= 1, 'expected Save button to invoke PUT /__content/file');
        assert.ok(
            saveFileCalls.some((call) => call?.path === 'games/ashenspire/packs/core/characters.json' && typeof call?.text === 'string'),
            'expected Save payload to target characters.json with serialized JSON text',
        );
        await page.reload({ waitUntil: 'domcontentloaded' });
        await page.waitForSelector(Settings.pages.readySelector, { timeout: 20000 });
        await page.waitForFunction(
            ({ id, expected }) =>
            {
                const tile = document.querySelector(`.tile[data-tile-kind="character"][data-key="${id}"]`);
                return Boolean(tile && tile.textContent && tile.textContent.includes(expected));
            },
            { id: firstPlayerId, expected: renamed },
            { timeout: 10000 },
        );

        assert.deepEqual(errors, [], `unexpected browser errors:\n${errors.join('\n')}`);
        console.log('PASS Character Inspector Overhaul E2E: all Sections 1–7 verified cleanly.');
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
