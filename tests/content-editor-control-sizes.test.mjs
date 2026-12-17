// Game rules form lines: one row per field with the label left and the control right, one height
// and a per-type width from config, and full-width rows only for wide types or layout "wide".
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import cases from './fixtures/content-editor-control-sizes.json' with { type: 'json' };
import { CreateFieldRenderers, RenderField } from '../tools/score-studio/contentEditor/fieldRenderers.js';
import {
    ApplyControlSizes,
    ControlSizeVariables,
    FieldIsWide,
} from '../tools/score-studio/contentEditor/formKit/controlSizes.js';
import {
    IsValidTunableValue,
    SetFormRowOverrides,
} from '../tools/score-studio/contentEditor/formKit/formRowSettings.js';
import { ProblemSlots } from '../tools/score-studio/contentEditor/formKit/fieldProblems.js';
import { REPO_ROOT } from '../tools/owner/ownerSteps.mjs';
import { installDom } from './helpers/dom.mjs';
import { UI_CONFIG } from './helpers/content-editor-config.mjs';

const { titles, fields, css, sizeTypes, domTag } = cases;
const { controlSizes } = UI_CONFIG.formKit;

let restoreDom;
before(() =>
{
    restoreDom = installDom();
});
after(() => restoreDom());

function renderLine(field)
{
    const registry = CreateFieldRenderers(UI_CONFIG);
    const context = {
        path: field.path,
        slots: new ProblemSlots(UI_CONFIG.formKit),
    };
    return RenderField(registry, UI_CONFIG, field, cases.value, context);
}

test(titles.numberRow, () =>
{
    const line = renderLine(fields.number);
    const children = [...line.children];
    assert.ok(line.className.includes(controlSizes.classes.inline));
    assert.ok(!line.className.includes(controlSizes.classes.wide));
    assert.ok(children[0].className.includes(UI_CONFIG.classes.label));
    assert.ok(children[1].className.includes(UI_CONFIG.classes.control));
    assert.ok(children[0].title.includes(fields.number.hint));
    assert.ok(children[0].title.includes(fields.number.label));
});

test(titles.sizesFromConfig, () =>
{
    const variables = ControlSizeVariables(UI_CONFIG);
    const heightName = controlSizes.variables.height;
    const pixel = controlSizes.units.pixel;
    assert.equal(variables[heightName], `${controlSizes.heightPx}${pixel}`);
    for (const [type, size] of Object.entries(controlSizes.widths))
    {
        const width = variables[`${controlSizes.variables.widthPrefix}${type}`];
        const min = variables[`${controlSizes.sharedVariables.min}${type}`];
        const max = variables[`${controlSizes.sharedVariables.max}${type}`];
        assert.equal(min, `${size.minPx}${pixel}`);
        assert.equal(max, `${size.maxPx}${pixel}`);
        assert.ok(width, type);
    }
});

test(titles.contentSizes, () =>
{
    const variables = ControlSizeVariables(UI_CONFIG);
    const prefix = controlSizes.variables.widthPrefix;
    assert.equal(variables[`${prefix}${sizeTypes.select}`], controlSizes.contentWidth);
    const numberWidth = variables[`${prefix}${sizeTypes.number}`];
    assert.ok(numberWidth.includes(`${controlSizes.widths.number.ch}${controlSizes.units.character}`));
    const textWidth = variables[`${prefix}${sizeTypes.text}`];
    assert.ok(textWidth.includes(String(controlSizes.widths.text.sharePercent)));
});

test(titles.labelFirst, () =>
{
    assert.ok(controlSizes.labelMinPercent > controlSizes.rowPercent - controlSizes.labelMinPercent);
    assert.ok(controlSizes.stackBelowPx > 0);
    const variables = ControlSizeVariables(UI_CONFIG);
    const cap = `${controlSizes.rowPercent - controlSizes.labelMinPercent}${controlSizes.units.container}`;
    const name = `${controlSizes.variables.widthPrefix}${sizeTypes.text}`;
    assert.ok(variables[name].includes(cap), name);
});

test(titles.relayout, () =>
{
    const element = document.createElement(domTag);
    document.body.append(element);
    ApplyControlSizes(element, UI_CONFIG);
    const tunable = controlSizes.tunables.list.find((entry) => entry.id === cases.tuned.id);
    const heightName = controlSizes.variables.height;
    const before = element.style.getPropertyValue(heightName);
    SetFormRowOverrides({ [tunable.id]: cases.tuned.value });
    const after = element.style.getPropertyValue(heightName);
    SetFormRowOverrides({});
    assert.notEqual(before, after);
    assert.equal(after, `${cases.tuned.value}${controlSizes.units.pixel}`);
    assert.equal(element.style.getPropertyValue(heightName), before);
    assert.ok(!IsValidTunableValue(controlSizes, tunable.id, tunable.max + 1));
    assert.ok(IsValidTunableValue(controlSizes, tunable.id, tunable.min));
});

test(titles.wideFields, () =>
{
    assert.equal(FieldIsWide(UI_CONFIG, fields.number), false);
    assert.equal(FieldIsWide(UI_CONFIG, fields.select), false);
    assert.equal(FieldIsWide(UI_CONFIG, fields.multiline), true);
    assert.equal(FieldIsWide(UI_CONFIG, fields.wideNumber), true);
    assert.equal(FieldIsWide(UI_CONFIG, fields.list), true);
    assert.ok(renderLine(fields.wideNumber).className.includes(controlSizes.classes.wide));
});

test(titles.cssRules, () =>
{
    const text = readFileSync(join(REPO_ROOT, css.file), cases.encoding);
    assert.ok(!text.includes(css.stackingRule));
    assert.ok(text.includes(css.bodyColumns));
    assert.ok(text.includes(css.heightVariable));
    assert.ok(text.includes(css.wideRule));
});
