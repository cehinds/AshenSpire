import test from 'node:test';
import assert from 'node:assert/strict';
import {
    IsClassDisabled,
    gameProfileClassAvailable,
} from '../src/model/gameProfileRun.js';
import { profileClassChoiceIds } from '../src/ui/models/ProfileClassChoiceModel.js';
import { MatchesFilter } from '../tools/score-studio/contentEditor/entryFilter.js';
import { ResolveSections } from '../tools/score-studio/contentEditor/contentConfig.js';
import { EDITOR_CONFIG } from './helpers/content-editor-config.mjs';
import { NeedsRebuild } from '../tools/content-editor-build.mjs';

test('IsClassDisabled and gameProfileClassAvailable turn off a class via player.enabled or classUnlocks.disabled', () =>
{
    const bySheet = {
        gameProfile: {
            id: 'test-profile',
            modules: { 'class-selection': { mode: 'configured' } },
            content: {
                classes: [
                    { id: 'reaver' },
                    { id: 'rogue' },
                    { id: 'starseer' },
                    { id: 'herald', enabled: false },
                ],
                classUnlocks: {
                    initial: ['reaver', 'rogue', 'starseer'],
                    sequence: ['herald'],
                },
            },
        },
    };
    assert.equal(IsClassDisabled(bySheet, 'herald'), true);
    assert.equal(IsClassDisabled(bySheet, 'reaver'), false);
    assert.equal(gameProfileClassAvailable(bySheet, { gameProfileUnlocks: { 'test-profile': { completedRunIds: ['r1', 'r2'] } } }, 'herald'), false);
    assert.equal(gameProfileClassAvailable(bySheet, {}, 'reaver'), true);

    const byList = {
        gameProfile: {
            id: 'test-profile',
            modules: { 'class-selection': { mode: 'configured' } },
            content: {
                classes: [{ id: 'reaver' }, { id: 'herald' }],
                classUnlocks: {
                    initial: ['reaver', 'herald'],
                    sequence: [],
                    disabled: ['herald'],
                },
            },
        },
    };
    assert.equal(IsClassDisabled(byList, 'herald'), true);
    assert.equal(gameProfileClassAvailable(byList, {}, 'herald'), false);
});

test('profileClassChoiceIds omits disabled classes from visible creation options', () =>
{
    const classes = ['reaver', 'rogue', 'starseer', 'herald'];
    const rules = {
        initial: ['reaver'],
        sequence: ['rogue', 'starseer', 'herald'],
        disabled: ['herald'],
    };
    const visible = profileClassChoiceIds(classes, rules, () => true);
    assert.deepEqual(visible, ['reaver', 'rogue', 'starseer']);

    const viaArg = profileClassChoiceIds(classes, { initial: ['reaver'], sequence: ['rogue', 'starseer', 'herald'] }, () => true, ['herald']);
    assert.deepEqual(viaArg, ['reaver', 'rogue', 'starseer']);
});

test('MatchesFilter supports present: true for separating player classes from enemies without game-specific tags', () =>
{
    const filter = { field: 'player', present: true };
    assert.equal(MatchesFilter({ id: 'reaver', player: { specialCardId: 'x' } }, filter), true);
    assert.equal(MatchesFilter({ id: 'ashRevenant', behaviour: {} }, filter), false);
});

test('Score Studio contentEditor exposes playerClasses and classUnlocks with expanded gameRoot and rebuild triggers', () =>
{
    const sections = ResolveSections(EDITOR_CONFIG);
    const playerClasses = sections.find((section) => section.id === 'playerClasses');
    const classUnlocks = sections.find((section) => section.id === 'classUnlocks');
    assert.ok(playerClasses, 'playerClasses section exists');
    assert.ok(classUnlocks, 'classUnlocks section exists');
    assert.ok(playerClasses.folder.endsWith('/packs/core/characters'));
    assert.ok(classUnlocks.file.endsWith('/packs/core/classUnlocks.json'));
    assert.equal(NeedsRebuild('games/ashenspire/packs/core/characters/reaver.json'), true);
    assert.equal(NeedsRebuild('games/ashenspire/packs/core/classUnlocks.json'), true);
});
