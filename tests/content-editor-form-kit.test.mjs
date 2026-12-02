// The Game content form kit: option sources, field problems, sourced dropdowns, number or token
// inputs, wording with a token picker, and checkboxes. Words come from contentEditorUi.json.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { ResolveSections } from '../tools/score-studio/contentEditor/contentConfig.js';
import { CreateFieldRenderers } from '../tools/score-studio/contentEditor/fieldRenderers.js';
import { KitText } from '../tools/score-studio/contentEditor/formKit/fieldChecks.js';
import { LoadModuleSource } from '../tools/score-studio/contentEditor/formKit/moduleSource.js';
import {
    FieldProblems,
    ProblemSlots,
} from '../tools/score-studio/contentEditor/formKit/fieldProblems.js';
import {
    IsEntrySource,
    SourceFiles,
    SourceFolders,
    SourceOptions,
} from '../tools/score-studio/contentEditor/formKit/optionSource.js';
import { FillTemplate } from '../src/model/textTemplate.js';
import {
    EDITOR_CONFIG,
    ExpandedSections,
    UI_CONFIG,
} from './helpers/content-editor-config.mjs';
import { installDom } from './helpers/dom.mjs';

const FIXTURE = JSON.parse(readFileSync(
    new URL('./fixtures/content-editor-form-kit.json', import.meta.url),
    'utf8',
));
const KIT = UI_CONFIG.formKit;
const SCOPE_KEY = 'test';
const CHANGE_EVENT = 'change';
const INPUT_EVENT = 'input';
const STATUS_FIELD_PATH = 'status';
const STATUSES_FILE = 'content/source/statuses.json';
const CARD_SECTIONS = (await ExpandedSections()).filter((section) => section.cardLimits);

const STORE = {
    Root: (file) =>
    {
        return file === FIXTURE.file
            ? FIXTURE.fileRoot
            : undefined;
    },
};

function readOptions(source)
{
    return SourceOptions(source, {
        store: STORE,
        sections: [FIXTURE.section],
        entryValue: FIXTURE.entry,
    });
}

function statusIds()
{
    return FIXTURE.fileRoot.list.map((item) => item.id);
}

function valueTokens()
{
    const { prefix, suffix } = FIXTURE.tokenSource;
    return Object.keys(FIXTURE.entry.values).map((key) => `${prefix}${key}${suffix}`);
}

// A render context like ContentSection.FieldContext builds, recording every onChange value.
function kitContext(path)
{
    const problems = new FieldProblems();
    const changes = [];
    const context = {
        path,
        onChange: (value) => changes.push(value),
        refresh: () => {},
        listId: () => '',
        options: readOptions,
        entryValue: () => FIXTURE.entry,
        kit: KIT,
        problems: problems.Scope(SCOPE_KEY),
        slots: new ProblemSlots(KIT),
    };
    return {
        problems,
        changes,
        context,
    };
}

function withDom(run)
{
    const restore = installDom();
    try
    {
        run(CreateFieldRenderers(UI_CONFIG));
    }
    finally
    {
        restore();
    }
}

function fire(element, type)
{
    element.dispatchEvent(new Event(type));
}

function optionValues(select)
{
    return select.children.map((option) => option.getAttribute('value'));
}

test('option sources read fixed lists, file ids, a section and keys inside the entry', () =>
{
    const fileSource = {
        file: FIXTURE.file,
        path: FIXTURE.section.entries[0].each,
    };
    assert.deepEqual(readOptions({ options: FIXTURE.fixedOptions }), FIXTURE.fixedOptions);
    assert.deepEqual(readOptions(fileSource), statusIds());
    assert.deepEqual(readOptions({ section: FIXTURE.section.id }), statusIds());
    assert.deepEqual(readOptions(FIXTURE.tokenSource), valueTokens());
    assert.deepEqual(readOptions({ section: FIXTURE.unknownStatus }), []);
});

test('an object source lists its keys but never a $ metadata key', () =>
{
    const wordsSource = {
        file: FIXTURE.file,
        path: FIXTURE.wordsPath,
    };
    assert.deepEqual(readOptions(wordsSource), FIXTURE.wordKeys);
});

test('an any source joins the options of its members in order, once each', () =>
{
    const fileSource = {
        file: FIXTURE.file,
        path: FIXTURE.section.entries[0].each,
    };
    const fixedSource = { options: FIXTURE.fixedOptions };
    const unionSource = {
        any: [
            fixedSource,
            FIXTURE.tokenSource,
            fileSource,
            fixedSource,
        ],
    };
    const expected = [
        ...FIXTURE.fixedOptions,
        ...valueTokens(),
        ...statusIds(),
    ];
    assert.deepEqual(readOptions(unionSource), expected);
    assert.equal(IsEntrySource(unionSource), true);
    assert.equal(IsEntrySource({ any: [fixedSource] }), false);
    assert.deepEqual(SourceFiles(unionSource, []), [FIXTURE.file]);
});

test('a section source on a folder section names that folder, so its files load first', () =>
{
    const sections = ResolveSections(EDITOR_CONFIG);
    const folderSection = sections.find((section) => section.folder);
    const source = {
        any: [
            { section: folderSection.id },
            { options: FIXTURE.fixedOptions },
        ],
    };
    assert.deepEqual(SourceFolders(source, sections), [folderSection.folder]);
    assert.deepEqual(SourceFiles(source, sections), []);
});

test('problems sit at a path, show under their parent, and a field fix clears them', () =>
{
    const problems = new FieldProblems();
    const scope = problems.Scope(SCOPE_KEY);
    scope.ReportField(FIXTURE.problemPath, FIXTURE.problemMessage);
    assert.equal(problems.Count(), 1);
    assert.equal(scope.At(FIXTURE.problemPath).length, 1);
    assert.equal(scope.Under(FIXTURE.parentPath).length, 1);
    assert.equal(scope.Under(FIXTURE.otherPath).length, 0);
    scope.ResetFields();
    assert.equal(problems.Count(), 0);
});

test('leaving a form drops refused typing but keeps a wrong stored value', () =>
{
    const problems = new FieldProblems();
    const scope = problems.Scope(SCOPE_KEY);
    scope.ReportField(FIXTURE.otherPath, FIXTURE.problemMessage);
    scope.ReportStored(FIXTURE.problemPath, FIXTURE.problemMessage);
    scope.ResetInput();
    assert.deepEqual(scope.All().map((found) => found.path), [FIXTURE.problemPath]);
    scope.ResetFields();
    assert.equal(problems.Count(), 0);
});

test('slots mark the control red and list messages on the line under the field', () =>
{
    withDom(() =>
    {
        const problems = new FieldProblems();
        const scope = problems.Scope(SCOPE_KEY);
        const slots = new ProblemSlots(KIT);
        const control = document.createElement('input');
        const line = document.createElement('div');
        slots.Add({
            path: FIXTURE.problemPath,
            control,
        });
        slots.Add({
            path: FIXTURE.parentPath,
            control: document.createElement('div'),
            line,
        });
        scope.ReportField(FIXTURE.problemPath, FIXTURE.problemMessage);
        slots.Show(scope);
        assert.ok(control.classList.contains(KIT.classes.hasProblem));
        assert.equal(line.textContent, FIXTURE.problemMessage);
        assert.equal(line.hidden, false);
        scope.ReportField(FIXTURE.problemPath, null);
        slots.Show(scope);
        assert.equal(control.classList.contains(KIT.classes.hasProblem), false);
        assert.equal(line.hidden, true);
    });
});

test('a sourced dropdown lists the file, flags an unlisted value and omits a blank choice', () =>
{
    withDom((renderers) =>
    {
        const field = {
            path: STATUS_FIELD_PATH,
            label: STATUS_FIELD_PATH,
            type: 'select',
            from: { section: FIXTURE.section.id },
            compact: true,
            omitEmpty: true,
        };
        const { problems, changes, context } = kitContext(STATUS_FIELD_PATH);
        const select = renderers.select.Control(field, FIXTURE.unknownStatus, context);
        const expected = [
            '',
            FIXTURE.unknownStatus,
            ...statusIds(),
        ];
        assert.deepEqual(optionValues(select), expected);
        assert.equal(select.children[0].textContent, field.label);
        const words = {
            value: FIXTURE.unknownStatus,
        };
        const message = FillTemplate(KIT.text.notInList, words);
        assert.deepEqual(context.problems.At(STATUS_FIELD_PATH).map((found) => found.message), [
            message,
        ]);
        select.value = statusIds()[0];
        fire(select, CHANGE_EVENT);
        assert.equal(problems.Count(), 0);
        select.value = '';
        fire(select, CHANGE_EVENT);
        assert.deepEqual(changes, [
            statusIds()[0],
            undefined,
        ]);
    });
});

test('a fixed dropdown keeps its old shape: no blank choice and no problems', () =>
{
    withDom((renderers) =>
    {
        const field = {
            path: STATUS_FIELD_PATH,
            label: STATUS_FIELD_PATH,
            type: 'select',
            options: FIXTURE.fixedOptions,
        };
        const { problems, context } = kitContext(STATUS_FIELD_PATH);
        const select = renderers.select.Control(field, FIXTURE.unknownStatus, context);
        const expected = [
            FIXTURE.unknownStatus,
            ...FIXTURE.fixedOptions,
        ];
        assert.deepEqual(optionValues(select), expected);
        assert.equal(problems.Count(), 0);
    });
});

test('number or token takes a number or a listed token and refuses anything else', () =>
{
    withDom((renderers) =>
    {
        const field = {
            path: STATUS_FIELD_PATH,
            label: STATUS_FIELD_PATH,
            type: 'numberOrToken',
            tokens: FIXTURE.tokenSource,
        };
        const { problems, changes, context } = kitContext(STATUS_FIELD_PATH);
        const input = renderers.numberOrToken.Control(field, valueTokens()[0], context);
        assert.equal(problems.Count(), 0);
        input.value = FIXTURE.typedNumber;
        fire(input, INPUT_EVENT);
        input.value = valueTokens()[1];
        fire(input, INPUT_EVENT);
        input.value = FIXTURE.junkText;
        fire(input, INPUT_EVENT);
        assert.deepEqual(changes, [
            Number(FIXTURE.typedNumber),
            valueTokens()[1],
        ]);
        const messages = context.problems.At(STATUS_FIELD_PATH).map((found) => found.message);
        assert.deepEqual(messages, [KitText(KIT, 'notNumberOrToken')]);
    });
});

test('wording inserts a picked token at the cursor and previews it filled', () =>
{
    withDom((renderers) =>
    {
        const field = {
            path: STATUS_FIELD_PATH,
            label: STATUS_FIELD_PATH,
            type: 'wording',
            tokens: FIXTURE.tokenSource,
        };
        const { changes, context } = kitContext(STATUS_FIELD_PATH);
        const wording = renderers.wording.Control(field, FIXTURE.wordingStart, context);
        const [editor, picker, preview] = wording.children;
        editor.selectionStart = FIXTURE.insertAt;
        editor.selectionEnd = FIXTURE.insertAt;
        const token = valueTokens()[0];
        picker.value = token;
        fire(picker, CHANGE_EVENT);
        const before = FIXTURE.wordingStart.slice(0, FIXTURE.insertAt);
        const after = FIXTURE.wordingStart.slice(FIXTURE.insertAt);
        const written = `${before}${token}${after}`;
        assert.deepEqual(changes, [written]);
        assert.equal(picker.value, '');
        assert.equal(preview.children[1].textContent, FillTemplate(written, FIXTURE.entry));
    });
});

test('a checkbox writes true or false', () =>
{
    withDom((renderers) =>
    {
        const field = {
            path: STATUS_FIELD_PATH,
            label: STATUS_FIELD_PATH,
            type: 'boolean',
        };
        const { changes, context } = kitContext(STATUS_FIELD_PATH);
        const control = renderers.boolean.Control(field, true, context);
        const checkbox = control.querySelector('input');
        assert.equal(checkbox.getAttribute('type'), 'checkbox');
        checkbox.checked = false;
        fire(checkbox, CHANGE_EVENT);
        checkbox.checked = true;
        fire(checkbox, CHANGE_EVENT);
        assert.deepEqual(changes, [
            false,
            true,
        ]);
    });
});

test('the Cards status dropdown lists every status any card file uses', async () =>
{
    const effectFields = EDITOR_CONFIG.fieldSets.card.find((field) => field.fields).fields;
    const statusField = effectFields.find((field) => field.path === STATUS_FIELD_PATH);
    assert.equal(statusField.type, 'select');
    await LoadModuleSource(statusField.from);
    const known = new Set(readOptions(statusField.from));
    for (const section of CARD_SECTIONS)
    {
        const cards = JSON.parse(readFileSync(section.file, 'utf8'));
        const used = cards.flatMap((card) => card.effects || [])
            .map((effect) => effect.status)
            .filter(Boolean);
        for (const status of used)
        {
            assert.ok(known.has(status), `${section.id}: ${status}`);
        }
    }
});

test('a sectionsWith source names every flagged section, so a new mechanics family counts', () =>
{
    const sections = ResolveSections(EDITOR_CONFIG);
    const flag = 'featurePanels';
    const flaggedFolders = sections
        .filter((section) => section[flag])
        .map((section) => section.folder);
    assert.ok(flaggedFolders.length > 1);
    assert.deepEqual(SourceFolders({ sectionsWith: flag }, sections), flaggedFolders);
    const statuses = sections.find((section) => section.file === STATUSES_FILE);
    const featureField = statuses.fields.find((field) => field.from?.sectionsWith);
    assert.deepEqual(SourceFolders(featureField.from, sections), flaggedFolders);
});

