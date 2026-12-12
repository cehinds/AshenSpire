// Where a Game rules field's value comes from, the override dot and Reset to inherited.
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import cases from './fixtures/content-editor-field-source.json' with { type: 'json' };
import {
    DecorateFieldSource,
    FieldSource,
    OverridesSource,
    RegisterFieldSourceResolver,
} from '../tools/score-studio/contentEditor/formKit/fieldSource.js';
import { installDom } from './helpers/dom.mjs';
import { UI_CONFIG } from './helpers/content-editor-config.mjs';

const { titles } = cases;
let restoreDom;
before(() =>
{
    restoreDom = installDom();
    UI_CONFIG.formKit.source.defaultLabels[cases.sectionId] = cases.label;
});
after(() => restoreDom());

function lineWithLabel()
{
    const line = document.createElement(cases.lineTag);
    const label = document.createElement(cases.labelTag);
    label.className = UI_CONFIG.classes.label;
    label.title = cases.title;
    line.append(label);
    line.labelNode = label;
    return line;
}

test(titles.tag, () =>
{
    const source = FieldSource(UI_CONFIG, cases.sectionId, cases.entryKey, cases.fieldPath);
    const line = lineWithLabel();
    DecorateFieldSource(UI_CONFIG, line, source, { own: undefined, reset: () => {} });
    assert.ok(line.labelNode.title.includes(cases.label));
    assert.ok(line.labelNode.title.includes(cases.title));
});

test(titles.dot, () =>
{
    const source = { label: cases.label, inherited: cases.inherited };
    assert.ok(OverridesSource(cases.own, source));
    assert.ok(!OverridesSource(cases.inherited, source));
    assert.ok(!OverridesSource(undefined, source));
    const line = lineWithLabel();
    let resets = 0;
    DecorateFieldSource(UI_CONFIG, line, source, { own: cases.own, reset: () => resets++ });
    const dot = line.querySelector(cases.dotSelector);
    assert.ok(dot);
    assert.ok(dot.title.includes(cases.label));
    assert.equal(resets, 0);
});

test(titles.resolver, () =>
{
    RegisterFieldSourceResolver(cases.sectionId, () => ({ label: cases.resolverLabel, inherited: 0 }));
    const source = FieldSource(UI_CONFIG, cases.sectionId, cases.entryKey, cases.fieldPath);
    assert.equal(source.label, cases.resolverLabel);
});

test(titles.none, () =>
{
    assert.equal(FieldSource(UI_CONFIG, cases.otherSection, cases.entryKey, cases.fieldPath), null);
    const line = lineWithLabel();
    DecorateFieldSource(UI_CONFIG, line, null, { own: cases.own, reset: () => {} });
    assert.equal(line.labelNode.title, cases.title);
});
