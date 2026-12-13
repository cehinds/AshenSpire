import { readFileSync, readdirSync } from 'node:fs';
import { ApplyScreenSections } from '../src/ui/screenSections.js';
import { MenuProblems } from '../tools/score-studio/studio/workspace/settingsLibrary/menuValidation.js';
import sections from '../games/ashenspire/ui/settings/screenSections.json' with { type: 'json' };
import test from 'node:test';
import assert from 'node:assert/strict';
import fixture from './fixtures/studio-menu-settings.json' with { type: 'json' };
import rows from '../games/ashenspire/ui/settings/rows.json' with { type: 'json' };
import device from '../games/ashenspire/ui/settings/deviceKeys.json' with { type: 'json' };
import gates from '../games/ashenspire/ui/settings/availability.json' with { type: 'json' };
import groups from '../games/ashenspire/ui/settings/groups.json' with { type: 'json' };
import run from '../games/ashenspire/ui/settings/runMenu.json' with { type: 'json' };
import title from '../games/ashenspire/ui/settings/titleMenu.json' with { type: 'json' };
import inspector from '../games/ashenspire/ui/settings/inspector.json' with { type: 'json' };

// The process loads each model for the first time after the in-memory config edits.
// The normal Node module resolver shares the JSON imports with the game.
test(fixture.title, async () =>
{
    rows.rows.find(row => row.key === fixture.key).def = false;
    rows.rows.find(row => row.key === fixture.style).shown = false;
    device.deviceKeys.push(fixture.freezeKey);
    groups.categories.reverse();
    groups.advanced.find(group => group.id === fixture.group).shown = false;
    groups.filing.sections[fixture.key] = fixture.layout;
    gates.rules.find(gate => gate.keys.includes(fixture.ordered)).module = fixture.equipment;
    run.panels[fixture.settings] = fixture.controls;
    run.footer.actions.find(action => action.control === fixture.command).label = fixture.caption;
    title.entries.find(row => row.action === fixture.titleAction).label = fixture.intro;
    title.entries.find(row => row.action === fixture.hide).shown = false;
    inspector.sectionOrder.reverse();
    inspector.resourceWords[fixture.hp] = fixture.alias;

    const screen = await import('../src/ui/screens/settings.js');
    assert.equal(screen.settingsRow(fixture.key).def, false);
    assert.equal(screen.settingsRows().find(row => row.key === fixture.style).retired, true);
    assert.equal(screen.CATEGORY_ORDER.at(-1), fixture.categories);
    assert.equal(screen.ADVANCED_GROUP_IDS.includes(fixture.group), false);

    const sync = await import('../src/model/settingsSync.js');
    assert.ok(sync.DEVICE_KEYS.includes(fixture.freezeKey));
    const filing = await import('../src/ui/models/AdvancedSettingsGroups.js');
    assert.equal(filing.advancedSection({ key: fixture.key }), fixture.layout);
    const gatesApi = await import('../src/ui/models/SettingsCapabilitiesModel.js');
    const row = { key: fixture.ordered };
    assert.equal(gatesApi.settingsRowAvailable(row, { modules: { cards: {} } }), false);
    assert.equal(gatesApi.settingsRowAvailable(row, { modules: { equipment: {} } }), true);

    const overlay = await import('../src/ui/components/overlay.js');
    assert.ok(overlay.panelFor(fixture.settings));
    assert.equal(overlay.panelFor(fixture.settings), overlay.panelFor(fixture.controls));
    const menu = await import('../src/ui/models/MenuModels.js');
    const foot = menu.menuOverlayModel({ tabs: [] }).children.at(-1);
    assert.ok(foot.children.some(child => child.accessibility.label === fixture.caption));
    const home = await import('../src/ui/screens/title.js');
    assert.ok(home.TitleMenuEntries(false).some(entry => entry.label === fixture.intro));
    assert.ok(home.TitleMenuEntries(true).every(entry =>
        entry.attrs.dataset.titleAction !== fixture.hide));
    const view = await import('../src/ui/models/CombatantInspectorSections.js');
    const model = view.projectCombatantInspector({ name: fixture.name });
    assert.equal(model.sections.at(-1).id, fixture.summary);
    assert.equal(view.ResourceWord(fixture.hp), fixture.alias);
});

test(fixture.sections, () =>
{
    const screen = structuredClone(sections.screens.title);
    const screenMap = { title: screen };
    const muted = new Map();
    const parent = {
        children: [],
        insertBefore(next, current)
        {
            this.children.splice(this.children.indexOf(next), 1);
            this.children.splice(this.children.indexOf(current), 0, next);
        },
    };
    parent.children = screen.map(({ name, selector }) => ({
        name,
        selector,
        parentNode: parent,
        style: { setProperty: (key, value) => muted.set(name, value) },
    }));
    const root = {
        querySelectorAll(selector)
        {
            return parent.children.filter(node => node.selector === selector);
        },
    };
    const original = [...parent.children];
    ApplyScreenSections(root, screenMap);
    assert.deepEqual(parent.children, original);
    assert.equal(muted.size, 0);
    screen.find(row => row.name === fixture.newRegion).order = -1;
    screen.find(row => row.name === fixture.hiddenRegion).visible = false;
    ApplyScreenSections(root, screenMap);
    assert.equal(parent.children[0].name, fixture.newRegion);
    assert.equal(muted.get(fixture.hiddenRegion), fixture.none);
    const sorted = [...parent.children];
    ApplyScreenSections(root, screenMap);
    assert.deepEqual(parent.children, sorted);
});

test(fixture.checked, () =>
{
    for (const filename of readdirSync(fixture.path))
    {
        if (!filename.endsWith(fixture.ext))
        {
            continue;
        }
        const path = fixture.path + filename;
        assert.deepEqual(MenuProblems(path, JSON.parse(readFileSync(path))), []);
    }
    const bad = structuredClone(sections);
    bad.screens.title[0].selector = fixture.badSelector;
    const invalid = structuredClone(title);
    invalid.entries[0].action = fixture.forbidden;
    const unknown = structuredClone(title);
    unknown.entries[0].labelId = fixture.forbidden;
    const duplicate = structuredClone(rows);
    duplicate.rows.push(duplicate.rows[0]);
    const validate = (name, value) => MenuProblems(fixture.path + name + fixture.ext, value);
    assert.ok(validate(fixture.screenFile, bad).length);
    assert.ok(validate(fixture.titleFile, invalid).length);
    assert.ok(validate(fixture.titleFile, unknown).length);
    assert.ok(validate(fixture.rowsFile, duplicate).length);
});
