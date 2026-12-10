// Score Studio's Saves section draws one line per old-run rule group from the policy file.
// No browser is used; the DOM is the test helper's.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { ResolveSections } from '../tools/score-studio/contentEditor/contentConfig.js';
import { CreateFieldRenderers } from '../tools/score-studio/contentEditor/fieldRenderers.js';
import { ChoiceLines } from '../tools/score-studio/contentEditor/formKit/choiceLines.js';
import {
    FieldProblems,
    ProblemSlots,
} from '../tools/score-studio/contentEditor/formKit/fieldProblems.js';
import { SourceOptions } from '../tools/score-studio/contentEditor/formKit/optionSource.js';
import { RunFieldChecks } from '../tools/score-studio/contentEditor/formKit/fieldChecks.js';
import '../tools/score-studio/contentEditor/formKit/saveUpgradesCheck.js';
import { REPIN_RULE_GROUP_IDS } from '../src/model/runRuleCopies.js';
import { REPO_ROOT } from '../tools/owner/ownerSteps.mjs';
import { EDITOR_CONFIG, UI_CONFIG } from './helpers/content-editor-config.mjs';
import { installDom } from './helpers/dom.mjs';

const POLICY_FILE = 'games/ashenspire/content/balanceSaveUpgrades.json';
const OWNER_TOOLS_FILE = 'tools/owner/ownerTools.json';
const SECTION_ID = 'saves';
const LINES_TYPE = 'choiceLines';
const SWITCH_PATH = 'repinOldRuns';
const RANGE_GROUP = 'rangePolicy';
const KEEP = 'keep';
const STALE_CHOICE = 'later';
const OPTION_SELECTOR = 'option';
const SELECT_SELECTOR = 'select';
const LINE_SELECTOR = `.${UI_CONFIG.mechanics.classes.line}`;
const CHANGE_EVENT = 'change';

function readRepoJson(path)
{
    return JSON.parse(readFileSync(join(REPO_ROOT, path), 'utf8'));
}

const SECTION = ResolveSections(EDITOR_CONFIG).find((section) => section.id === SECTION_ID);
const LINES_FIELD = SECTION.fields.find((field) => field.type === LINES_TYPE);

function renderContext(entryValue)
{
    const changes = [];
    const context = {
        path: LINES_FIELD.path,
        onChange: (value) => changes.push(structuredClone(value)),
        refresh: () =>
        {},
        listId: () => '',
        options: (source) => SourceOptions(source, {
            sections: [],
            entryValue,
        }),
        entryValue: () => entryValue,
        root: (file) => readRepoJson(file),
        kit: UI_CONFIG.formKit,
        problems: new FieldProblems().Scope(SECTION_ID),
        slots: new ProblemSlots(UI_CONFIG.formKit),
    };
    return {
        changes,
        context,
    };
}

function withControl(entryValue, run)
{
    const restore = installDom();
    try
    {
        const renderers = CreateFieldRenderers(UI_CONFIG);
        const rendered = renderContext(entryValue);
        const value = entryValue[LINES_FIELD.path];
        const control = renderers[LINES_TYPE].Control(
            LINES_FIELD,
            value,
            rendered.context,
        );
        run(control, rendered);
    }
    finally
    {
        restore();
    }
}

test('the Saves section edits the policy file the game reads, and the owner may write it', () =>
{
    assert.equal(SECTION.file, POLICY_FILE);
    const switchField = SECTION.fields.find((field) => field.path === SWITCH_PATH);
    assert.equal(switchField.type, 'boolean');
    const renderers = CreateFieldRenderers(UI_CONFIG);
    for (const field of SECTION.fields)
    {
        assert.ok(renderers[field.type], field.type);
    }
    const ownerTools = JSON.stringify(readRepoJson(OWNER_TOOLS_FILE));
    assert.ok(ownerTools.includes('games/ashenspire/content/'));
});

test('one line per rule group, named and explained by the policy file', () =>
{
    const policy = readRepoJson(POLICY_FILE);
    const lines = ChoiceLines(policy, LINES_FIELD);
    const groupIds = lines.map((line) => line.relativePath.split('.')[0]);
    assert.deepEqual(groupIds, [...REPIN_RULE_GROUP_IDS]);
    for (const [index, line] of lines.entries())
    {
        const group = policy.ruleGroups[groupIds[index]];
        assert.equal(line.label, group.label);
        assert.equal(line.hint, group.hint);
        assert.equal(line.value, group.onLoad);
        assert.deepEqual(line.optionWords, policy.choices);
    }
});

test('each line offers the choice words and writes the picked choice to its group', () =>
{
    const policy = readRepoJson(POLICY_FILE);
    const before = readFileSync(join(REPO_ROOT, POLICY_FILE), 'utf8');
    withControl(policy, (control, { changes }) =>
    {
        const lines = control.querySelectorAll(LINE_SELECTOR);
        assert.equal(lines.length, REPIN_RULE_GROUP_IDS.length);
        const first = lines[0];
        assert.equal(first.title, policy.ruleGroups[RANGE_GROUP].hint);
        const select = first.querySelector(SELECT_SELECTOR);
        const options = [...select.querySelectorAll(OPTION_SELECTOR)];
        const words = options.map((option) => option.textContent);
        assert.deepEqual(words, Object.values(policy.choices));
        select.value = KEEP;
        select.dispatchEvent(new globalThis.Event(CHANGE_EVENT));
        assert.equal(changes.length, 1);
        assert.equal(changes[0][RANGE_GROUP].onLoad, KEEP);
    });
    assert.equal(readFileSync(join(REPO_ROOT, POLICY_FILE), 'utf8'), before);
});

test('a stored choice the file does not list is shown and flagged', () =>
{
    const policy = readRepoJson(POLICY_FILE);
    policy.ruleGroups[RANGE_GROUP].onLoad = STALE_CHOICE;
    withControl(policy, (control, { context }) =>
    {
        const select = control.querySelector(SELECT_SELECTOR);
        assert.equal(select.value, STALE_CHOICE);
        const path = `${LINES_FIELD.path}.${RANGE_GROUP}.onLoad`;
        assert.equal(context.problems.At(path).length, 1);
    });
});

test("the Saves check puts a policy mistake on its field in the file's own words", () =>
{
    const policy = readRepoJson(POLICY_FILE);
    policy.ruleGroups[RANGE_GROUP].onLoad = STALE_CHOICE;
    const scope = new FieldProblems().Scope(SECTION_ID);
    RunFieldChecks({
        names: SECTION.fieldChecks,
        entryValue: policy,
        scope,
        context: { kit: UI_CONFIG.formKit },
    });
    const path = `${LINES_FIELD.path}.${RANGE_GROUP}.onLoad`;
    const [found] = scope.At(path);
    assert.ok(found);
    assert.ok(found.message.includes(STALE_CHOICE));
    assert.ok(found.message.includes(RANGE_GROUP));
});
