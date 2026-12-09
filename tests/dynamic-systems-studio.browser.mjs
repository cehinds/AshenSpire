// End-to-end Playwright browser test for the Dynamic Systems Authoring Overhaul
// (Milestones 1-4: Attributes & Migration, Rewards Designer, Progression & CR, UI Layout Studio)
// plus dynamic 4-attribute Character Inspector verification in Score Studio Workspace.
import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { LaunchStudio, Pause } from './helpers/studio-playtest-driver.mjs';
import { Settings } from '../tools/workspace-dev/shared.mjs';

const STUDIO_PAGE = '/tools/score-studio/index.html';

function shotsDirFromArgs()
{
    const idx = process.argv.indexOf('--shots');
    return idx >= 0 && process.argv[idx + 1]
        ? process.argv[idx + 1]
        : null;
}

async function openViewPane(page, labelText)
{
    const viewBtn = page.locator('.topbar .menus button.ctl', { hasText: 'View' });
    await viewBtn.click();
    await Pause(200);
    const menuItem = page.locator('.menu button, .menu .mi, .menu-pop button', {
        hasText: labelText,
    }).first();
    await menuItem.waitFor({ state: 'visible', timeout: 5000 });
    await menuItem.click();
    await Pause(500);
}

async function run()
{
    const shotsDir = shotsDirFromArgs();
    if (shotsDir)
    {
        mkdirSync(shotsDir, { recursive: true });
    }
    const { server, browser } = await LaunchStudio();
    const page = await browser.newPage({ viewport: { width: 1440, height: 960 } });
    const errors = [];
    page.on('pageerror', (err) =>
    {
        console.error('PAGEERROR:', err.message);
        errors.push(`pageerror: ${err.message}`);
    });

    try
    {
        await page.goto(`${server.origin}${STUDIO_PAGE}`, { waitUntil: 'domcontentloaded' });
        await page.waitForSelector(Settings.pages.readySelector, { timeout: 20000 });
        await Pause(500);

        // 1. Dynamic 4-attribute Character Inspector check
        await page.waitForSelector('.ci-gallery-bar', { timeout: 20000 });
        await page.locator('.ci-gallery-bar button[data-ci-kind-filter="player"]').click();
        await Pause(200);
        await page.locator('.tile[data-tile-kind="character"]').first().click();
        await page.waitForSelector('.ci-root', { timeout: 10000 });
        await Pause(300);

        const attrCells = await page.locator('.ci-root [data-ci-attr]').evaluateAll(
            (nodes) => nodes.map((n) => n.dataset.ciAttr),
        );
        assert.deepEqual(
            attrCells,
            ['might', 'agility', 'constitution', 'mind'],
            `expected dynamic 4-attribute cells, got ${JSON.stringify(attrCells)}`,
        );
        assert.ok(await page.locator('.ci-sticky-nav').isVisible(), 'sticky nav should render');
        assert.ok(await page.locator('.ci-color-swatch').isVisible(), 'color tint swatch should render');
        const rootText = await page.locator('.ci-root').innerText();
        assert.match(
            rootText,
            /attribute triggered rules/i,
            'Stats section should display live Attribute Triggered Rules card',
        );
        if (shotsDir)
        {
            await page.screenshot({ path: join(shotsDir, '01-character-inspector-4stats.png') });
        }

        // 1b. Enemy Character Inspector: CR pill, CR card, and Per-Enemy Drop Table card
        await page.locator('.ci-gallery-bar button[data-ci-kind-filter="enemy"]').click();
        await Pause(200);
        await page.locator('.tile[data-tile-kind="character"]').first().click();
        await Pause(350);
        const enemyText = await page.locator('.ci-root').innerText();
        assert.match(enemyText, /challenge rating/i, 'Enemy inspector should show live CR card');
        assert.match(enemyText, /per-enemy drop table/i, 'Enemy inspector should show drops card');
        assert.ok(await page.locator('.ci-stat-pill.is-cr').isVisible(), 'sticky nav should show CR pill for enemies');
        if (shotsDir)
        {
            await page.screenshot({ path: join(shotsDir, '06-character-inspector-enemy.png') });
        }

        // 2. Milestone 1: Attributes Studio pane
        await openViewPane(page, 'Attributes');
        await page.waitForSelector('#tab-attributes .sys-studio', { timeout: 10000 });
        await Pause(400);
        const attrText = await page.locator('#tab-attributes').innerText();
        assert.ok(attrText.includes('Might'), 'Attributes Studio should render Might');
        assert.ok(attrText.includes('Agility'), 'Attributes Studio should render Agility');
        assert.ok(attrText.includes('Constitution'), 'Attributes Studio should render Constitution');
        assert.ok(attrText.includes('Mind'), 'Attributes Studio should render Mind');
        if (shotsDir)
        {
            await page.screenshot({ path: join(shotsDir, '02-attributes-studio.png') });
        }

        // 3. Milestone 2: Rewards Designer pane
        await openViewPane(page, 'Rewards');
        await page.waitForSelector('#tab-rewards .sys-studio', { timeout: 10000 });
        await Pause(400);
        const rewardsText = await page.locator('#tab-rewards').innerText();
        assert.ok(
            rewardsText.toLowerCase().includes('reward') || rewardsText.toLowerCase().includes('loot'),
            'Rewards Designer should render rules and loot tables',
        );
        const addRuleBtn = page.locator('#tab-rewards button', { hasText: /Add Reward Rule/i }).first();
        if (await addRuleBtn.isVisible())
        {
            await addRuleBtn.click();
            await Pause(250);
        }
        const simBtn = page.locator('#tab-rewards button', { hasText: /Simulate/i }).first();
        if (await simBtn.isVisible())
        {
            await simBtn.click();
            await Pause(300);
        }
        if (shotsDir)
        {
            await page.screenshot({ path: join(shotsDir, '03-rewards-designer.png') });
        }

        // 4. Milestone 3: Progression & CR Studio pane
        await openViewPane(page, 'Progression & CR');
        await page.waitForSelector('#tab-progression .sys-studio', { timeout: 10000 });
        await Pause(400);
        const progText = await page.locator('#tab-progression').innerText();
        assert.ok(
            progText.includes('CR') || progText.toLowerCase().includes('progression'),
            'Progression & CR Studio should render CR controls and scaling curves',
        );
        if (shotsDir)
        {
            await page.screenshot({ path: join(shotsDir, '04-progression-cr-studio.png') });
        }

        // 5. Milestone 4: UI Layout Studio pane (+ Live Underlay iframe + HUD Tokens tab)
        await openViewPane(page, 'UI Layout');
        await page.waitForSelector('#tab-ui-layout .sys-studio', { timeout: 10000 });
        await Pause(400);
        const layoutText = await page.locator('#tab-ui-layout').innerText();
        assert.ok(
            layoutText.toLowerCase().includes('desktop') || layoutText.toLowerCase().includes('layout'),
            'UI Layout Studio should render Visual Canvas, breakpoints, and JSON view',
        );
        const underlayCount = await page.locator('#tab-ui-layout .uil-underlay-frame').count();
        assert.equal(underlayCount, 1, 'UI Layout Studio should mount Live Screen Underlay iframe');
        await page.locator('#tab-ui-layout #uil-rt-hud').click();
        await Pause(250);
        const hudTokensText = await page.locator('#tab-ui-layout #uil-right-body').innerText();
        assert.ok(hudTokensText.includes('--hud-'), 'HUD Tokens tab should expose --hud-* tokens');
        if (shotsDir)
        {
            await page.screenshot({ path: join(shotsDir, '05-ui-layout-studio.png') });
        }

        // 6. Live Game verification at Desktop (1280x800) & Mobile (390x844)
        for (const vp of [{ name: 'desktop', width: 1280, height: 800 }, { name: 'mobile', width: 390, height: 844 }])
        {
            const gamePage = await browser.newPage({ viewport: { width: vp.width, height: vp.height } });
            gamePage.on('pageerror', err => errors.push(`game(${vp.name}) pageerror: ${err.message}`));
            await gamePage.goto(`${server.origin}/index.html?shot=combat`, { waitUntil: 'domcontentloaded' });
            await gamePage.waitForSelector('.combat', { timeout: 20000 });
            await Pause(400);
            const hasUiLayout = await gamePage.evaluate(() => Boolean(window.uiLayout && typeof window.uiLayout.get === 'function'));
            assert.equal(hasUiLayout, true, `window.uiLayout should be registered on live game (${vp.name})`);
            await gamePage.close();
        }

        assert.deepEqual(errors, [], `unexpected browser errors:\n${errors.join('\n')}`);
        console.log('PASS Dynamic Systems Studio E2E: all 4 Studio panels + HUD Tokens + Live Underlay + Live Game (1280x800 & 390x844) verified cleanly.');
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
