// The folded Advanced group at the end of a Game rules form.
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import cases from './fixtures/content-editor-advanced-group.json' with { type: 'json' };
import {
    AdvancedGroup,
    SplitAdvanced,
} from '../tools/score-studio/contentEditor/formKit/advancedGroup.js';
import { SetAdvancedOpen } from '../tools/score-studio/contentEditor/formKit/formRowSettings.js';
import { installDom } from './helpers/dom.mjs';
import { UI_CONFIG } from './helpers/content-editor-config.mjs';

const { titles, fields, lineTag } = cases;
let restoreDom;
before(() =>
{
    restoreDom = installDom();
});
after(() => restoreDom());

function lines()
{
    return fields.map(() => document.createElement(lineTag));
}

test(titles.split, () =>
{
    const { ordinary, advanced } = SplitAdvanced(fields);
    assert.deepEqual(ordinary.map((field) => field.path), fields.filter((f) => !f.advanced).map((f) => f.path));
    assert.deepEqual(advanced.map((field) => field.path), fields.filter((f) => f.advanced).map((f) => f.path));
});

test(titles.group, () =>
{
    SetAdvancedOpen(false);
    const group = AdvancedGroup(UI_CONFIG, lines());
    const { classes } = UI_CONFIG.formKit.advanced;
    assert.ok(group.className.includes(classes.group));
    assert.equal(group.open, false);
    SetAdvancedOpen(true);
    assert.equal(group.open, true);
    assert.equal(group.querySelector(cases.bodySelector).children.length, fields.length);
    SetAdvancedOpen(false);
});

test(titles.none, () =>
{
    assert.equal(AdvancedGroup(UI_CONFIG, []), null);
});
