// Every word the Add stat and Remove stat dialogs and their menu entries read has a text.
import test from 'node:test';
import assert from 'node:assert/strict';
import fixture from './fixtures/attribute-stat-dialog-config.json' with { type: 'json' };
import dialogConfig from
    '../tools/score-studio/studio/attributeStatDialog.json' with { type: 'json' };
import studioKit from '../tools/score-studio/studio/kit/systemsStudio.json' with { type: 'json' };
import { derivedStatCatalog } from '../src/content/generated/derivedStatCatalog.js';
import { DISCLOSURE_TIERS } from '../src/model/disclosure.js';
import { SystemsText } from '../tools/score-studio/studio/kit/systemsText.js';

const VIEW = studioKit.attributeDefaults.formulaView;

function missing(paths)
{
    return paths.filter(path => SystemsText(path) === path);
}

function wordPaths(area)
{
    return Object.values(area.words).map(word => [area.path, word].join(dialogConfig.pathJoin));
}

test(fixture.names.add, () =>
{
    const optionPaths = DISCLOSURE_TIERS.map(tier => [
        dialogConfig.add.path,
        dialogConfig.add.words.disclosureOptions,
        tier,
    ].join(dialogConfig.pathJoin));
    const problemPaths = fixture.problems.map(problem => [
        dialogConfig.add.path,
        dialogConfig.add.words.problems,
        problem,
    ].join(dialogConfig.pathJoin));
    const paths = [
        ...wordPaths(dialogConfig.add).filter(path => ![
            dialogConfig.add.words.disclosureOptions,
            dialogConfig.add.words.problems,
            dialogConfig.add.words.feedTargetLabels,
        ].some(word => path.endsWith(word))),
        ...optionPaths,
        ...problemPaths,
    ];
    assert.deepEqual(missing(paths), []);
});

test(fixture.names.remove, () =>
{
    assert.deepEqual(missing(wordPaths(dialogConfig.remove)), []);
});

test(fixture.names.menus, () =>
{
    const names = [
        VIEW.menuText.addStat,
        VIEW.textNames.trashGlyph,
        VIEW.textNames.trashTip,
        VIEW.textNames.colOn,
        VIEW.textNames.onTip,
        VIEW.textNames.offTip,
        VIEW.textNames.lockTip,
        VIEW.textNames.coreNoteTip,
    ];
    const paths = names.map(name => [VIEW.textKey, name].join(VIEW.textPathJoin));
    assert.deepEqual(missing(paths), []);
});

test(fixture.names.feeds, () =>
{
    const paths = derivedStatCatalog.feedTargets.map(target => [
        dialogConfig.add.path,
        dialogConfig.add.words.feedTargetLabels,
        target.replace(dialogConfig.add.targetDot, dialogConfig.add.targetKeyDot),
    ].join(dialogConfig.pathJoin));
    assert.deepEqual(missing(paths), []);
    paths.forEach(path => assert.ok(!/[.]\w/.test(SystemsText(path))));
});
