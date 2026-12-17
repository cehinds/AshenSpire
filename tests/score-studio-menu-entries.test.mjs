// Window > Game rules shows when the workspace is docked; Rename card finds the header field.
import test from 'node:test';
import assert from 'node:assert/strict';
import cases from './fixtures/score-studio-menu-entries.json' with { type: 'json' };
import menuTable from '../tools/score-studio/studio/menuCommands.json' with { type: 'json' };

const { testNames } = cases;

function allEntries()
{
    return menuTable.menus.flatMap(menu => menu.entries ?? []);
}

test(testNames.rules, () =>
{
    const windowMenu = menuTable.menus.find(menu => menu.id === cases.windowMenuId);
    const shown = windowMenu.entries.filter(entry => entry.labelKey === cases.gameRulesLabelKey
        && !entry[cases.hideKey]);
    assert.equal(shown.length, 1);
});

test(testNames.rename, () =>
{
    const renames = allEntries().filter(entry => entry.action === cases.renameAction);
    assert.ok(renames.length > 0);
    renames.forEach(entry => assert.ok(entry.nameInputSelector));
});
