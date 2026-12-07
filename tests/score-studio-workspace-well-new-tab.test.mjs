// Unit tests for the Edge-style '+' new tab button in Score Studio's well tab strips.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
    WellNewTabChoices,
} from '../tools/score-studio/studio/workspace/panels/panelsWellNewTab.js';
import { LayoutConfig } from '../tools/score-studio/studio/workspace/panels/panelsShared.js';

test('WellNewTabChoices lists workspace well panes first and excludes hidden/card-section panes', () =>
{
    const panels = structuredClone(LayoutConfig.defaultPanels);
    const groupId = panels.well.root.id;
    const { wellPanes, morePanes } = WellNewTabChoices(panels, groupId);

    const wellIds = wellPanes.map((entry) => entry.id);
    const moreIds = morePanes.map((entry) => entry.id);

    // Core well panes offered in the primary group (Sandbox is merged into Playtest J).
    assert.ok(wellIds.includes('J'));
    assert.ok(wellIds.includes('K'));
    assert.ok(wellIds.includes('X:rules'));
    assert.equal(wellIds.includes('X:sandbox'), false);

    // Secondary dockable tool panes offered under More panes.
    assert.ok(moreIds.includes('U'));
    assert.ok(moreIds.includes('N'));
    assert.ok(moreIds.includes('L'));
    assert.ok(moreIds.includes('OUT'));

    // Hidden panes, card sections, and git subviews are excluded.
    const allIds = [...wellIds, ...moreIds];
    assert.equal(allIds.includes('M'), false);
    assert.equal(allIds.includes('O'), false);
    assert.equal(allIds.includes('E2'), false);
    assert.equal(allIds.includes('NC'), false);

    // Gallery is already open in the default group, so it is omitted from wellIds.
    assert.equal(wellIds.includes('gallery'), false);
});

test('WellNewTabChoices offers Gallery when a split group does not contain it', () =>
{
    const panels = structuredClone(LayoutConfig.defaultPanels);
    panels.well.root = {
        type: 'group',
        id: 'g2',
        tabs: ['K'],
        active: 'K',
    };
    const { wellPanes } = WellNewTabChoices(panels, 'g2');
    assert.equal(wellPanes[0].id, 'gallery');
    const codeEntry = wellPanes.find((entry) => entry.id === 'K');
    assert.equal(codeEntry.inGroup, true);
    assert.ok(codeEntry.hint.length > 0);
});
