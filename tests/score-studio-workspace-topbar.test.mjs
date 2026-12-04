// The workspace top bar and menu bar (docs/design/studio-mockup-port.md, tasks 3.1 and 3.2):
// how the bar fits, what the status pill says and how the menu map covers Studio's commands.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import topbar from '../tools/score-studio/studio/workspace/config/topbar.json' with { type: 'json' };
import { PickTopbarStage } from '../tools/score-studio/studio/workspace/topbar/topbarFit.js';

const MENUS_WIDTH = 230;
const PADDING = 16;
const WIDTH_STAGES = [
    [1264, topbar.fit.stages.full],
    [1000, topbar.fit.stages.scaled],
    [760, topbar.fit.stages.scaled],
    [620, topbar.fit.stages.icons],
    [500, topbar.fit.stages.menu],
];

test('the top bar fit picks the full, scaled, icon and folded stages by width', () =>
{
    for (const [width, stage] of WIDTH_STAGES)
    {
        const picked = PickTopbarStage(width - PADDING, MENUS_WIDTH);
        assert.equal(picked.stage, stage, `${width}px`);
    }
});

test('the fixed stage uses each part\'s fixed width and a scaled one stays between the bounds', () =>
{
    const full = PickTopbarStage(1264 - PADDING, MENUS_WIDTH);
    Object.entries(topbar.fit.widths).forEach(([part, [, fixed]]) =>
    {
        assert.equal(full.sizes[part], fixed, part);
    });
    const scaled = PickTopbarStage(900 - PADDING, MENUS_WIDTH);
    Object.entries(topbar.fit.widths).forEach(([part, [smallest, fixed]]) =>
    {
        assert.ok(scaled.sizes[part] >= smallest && scaled.sizes[part] <= fixed, part);
    });
});

test('the icon and folded stages use the icon widths', () =>
{
    const icons = PickTopbarStage(620 - PADDING, MENUS_WIDTH);
    assert.deepEqual(icons.sizes, topbar.fit.icons);
    assert.deepEqual(PickTopbarStage(500 - PADDING, MENUS_WIDTH).sizes, topbar.fit.icons);
});

test('the fit table matches the mockup TOPBAR_FIT', () =>
{
    const mockupFile = fileURLToPath(
        new URL('../docs/design/mockup/studio-workspace-mockup.html', import.meta.url),
    );
    const source = readFileSync(mockupFile, 'utf8');
    const block = source.match(/const TOPBAR_FIT = (\{[\s\S]*?\n  \});/)[1];
    const mockup = new Function(`return ${block};`)();
    assert.deepEqual(topbar.fit.widths, mockup.widths);
    assert.deepEqual(topbar.fit.icons, mockup.icons);
    assert.equal(topbar.fit.gap, mockup.gap);
    assert.equal(topbar.fit.scaleSteps, mockup.scaleSteps);
});
