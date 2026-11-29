// Form lines of templated entries: inherited values are greyed and locked with Override; own
// values show Override ticked; untemplated entries draw exactly as before, with no Override box.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import {
    ApplyTemplates,
    EntryTemplates,
} from '../tools/score-studio/contentEditor/entryTemplates.js';
import { CreateFieldRenderers } from '../tools/score-studio/contentEditor/fieldRenderers.js';
import { ProblemSlots } from '../tools/score-studio/contentEditor/formKit/fieldProblems.js';
import { SectionTemplates } from '../tools/score-studio/contentEditor/sectionTemplates.js';
import { REPO_ROOT } from '../tools/owner/ownerSteps.mjs';
import { installDom } from './helpers/dom.mjs';
import { EDITOR_CONFIG, UI_CONFIG } from './helpers/content-editor-config.mjs';

const TEMPLATES_FILE = JSON.parse(readFileSync(join(REPO_ROOT, EDITOR_CONFIG.templates.file)));
const CARD_KIND = 'cards';
const NAME_FIELD = EDITOR_CONFIG.fieldSets.card.find((field) => field.path === 'name');
const CLASSES = UI_CONFIG.classes;
const CHECKBOX_SELECTOR = 'input[type=checkbox]';
const NEW_ID = 'qa.newAttack';
const OWN_NAME = 'Own Name';

let restoreDom;
before(() =>
{
    restoreDom = installDom();
});
after(() => restoreDom());

function cardTemplates()
{
    return new EntryTemplates(
        TEMPLATES_FILE.kinds[CARD_KIND],
        TEMPLATES_FILE.messages,
        TEMPLATES_FILE.idPattern,
    );
}

function sectionTemplates(store)
{
    const host = document.createElement('div');
    const section = new SectionTemplates({
        config: { templates: CARD_KIND },
        store,
        ui: UI_CONFIG,
        renderers: CreateFieldRenderers(UI_CONFIG),
        templateSource: {},
        host,
        setStatus: () => {},
        hooks: {
            entriesOf: () => [],
            onCreated: () => {},
            onOverridden: () => {},
        },
    });
    section.templates = cardTemplates();
    return section;
}

function entryOf(value, templates)
{
    const entry = {
        key: value.id,
        file: 'cards.json',
        Read: () => value,
    };
    ApplyTemplates([entry], templates);
    return entry;
}

function fieldContext()
{
    return {
        onChange: () => {},
        refresh: () => {},
        listId: () => '',
        slots: new ProblemSlots(UI_CONFIG.formKit),
    };
}

function recordingStore()
{
    return {
        marked: [],
        MarkChanged(path)
        {
            this.marked.push(path);
        },
    };
}

function lineFor(section, entry)
{
    return section.FieldLine(entry, NAME_FIELD, fieldContext());
}

function control(line)
{
    return line.querySelector(`.${CLASSES.control.split(' ')[0]}`);
}

test('an untemplated entry gets no inherited line, so it draws as before', () =>
{
    const templates = cardTemplates();
    const section = sectionTemplates(recordingStore());
    const entry = entryOf({ id: 'core.strike', name: 'Strike' }, templates);
    assert.equal(lineFor(section, entry), null);
    assert.deepEqual(section.HeadLines(entry), []);
});

test('an inherited field shows the template value greyed and locked, Override unticked', () =>
{
    const templates = cardTemplates();
    const section = sectionTemplates(recordingStore());
    const raw = templates.NewEntry(NEW_ID, 'attack');
    const line = lineFor(section, entryOf(raw, templates));
    const inheritedName = templates.Inherited(raw).name;
    assert.ok(line.classList.contains(CLASSES.inherited));
    assert.equal(control(line).value, inheritedName);
    assert.equal(control(line).disabled, true);
    const box = line.querySelector(CHECKBOX_SELECTOR);
    assert.equal(box.checked, false);
    assert.equal(box.disabled, false);
});

test('ticking Override copies the value in; unticking removes it again', () =>
{
    const templates = cardTemplates();
    const store = recordingStore();
    const section = sectionTemplates(store);
    const raw = templates.NewEntry(NEW_ID, 'attack');
    const entry = entryOf(raw, templates);
    const box = lineFor(section, entry).querySelector(CHECKBOX_SELECTOR);
    box.checked = true;
    box.dispatchEvent(new Event('change'));
    assert.equal(raw.name, templates.Inherited(raw).name);
    assert.deepEqual(store.marked, [entry.file]);
    const ownLine = lineFor(section, entry);
    assert.equal(ownLine.classList.contains(CLASSES.inherited), false);
    assert.equal(control(ownLine).disabled, false);
    const ownBox = ownLine.querySelector(CHECKBOX_SELECTOR);
    assert.equal(ownBox.checked, true);
    ownBox.checked = false;
    ownBox.dispatchEvent(new Event('change'));
    assert.equal(Object.hasOwn(raw, 'name'), false);
});

test('an own value shows Override ticked and the form head names the template', () =>
{
    const templates = cardTemplates();
    const section = sectionTemplates(recordingStore());
    const raw = {
        ...templates.NewEntry(NEW_ID, 'attack'),
        name: OWN_NAME,
    };
    const entry = entryOf(raw, templates);
    const line = lineFor(section, entry);
    assert.equal(control(line).value, OWN_NAME);
    assert.equal(line.querySelector(CHECKBOX_SELECTOR).checked, true);
    const [note] = section.HeadLines(entry);
    assert.ok(note.textContent.includes('attack'));
    assert.equal(entry.View().name, OWN_NAME);
});
