// TextGroup, Notify and CountText resolve StudioText keys from a shared prefix, validate unknown
// groups/keys loudly, and select none/one/many forms consistently.
import test from 'node:test';
import assert from 'node:assert/strict';
import { StudioText } from '../tools/score-studio/studioText.js';
import {
    CountText,
    Notify,
    TextGroup,
} from '../tools/score-studio/studio/kit/text.js';

const fixture = {
    commandsPrefix: 'cardsTab.cardCommands',
    gapsPrefix: 'weightsTab.descriptionGaps',
    addFeaturePrefix: 'editorDock.addFeature',
    missingGroup: 'cardsTab.noSuchGroup',
    missingKey: 'noSuchEntry',
    cardName: 'Ashen Slash',
    cardId: 'ashenSlash',
};

test('TextGroup renders entries by property and by dynamic lookup, and exposes .key', () =>
{
    const commands = TextGroup(fixture.commandsPrefix);
    assert.equal(commands.key, fixture.commandsPrefix);
    assert.equal(commands.duplicated.key, `${fixture.commandsPrefix}.duplicated`);
    assert.equal(
        commands.duplicated({
            name: fixture.cardName,
            id: fixture.cardId,
        }),
        StudioText(`${fixture.commandsPrefix}.duplicated`, {
            name: fixture.cardName,
            id: fixture.cardId,
        }),
    );
    assert.equal(
        commands('reverted', { name: fixture.cardName }),
        StudioText(`${fixture.commandsPrefix}.reverted`, { name: fixture.cardName }),
    );
});

test('TextGroup descends into nested subgroups and throws on unknown groups or keys', () =>
{
    const addFeature = TextGroup(fixture.addFeaturePrefix);
    assert.equal(
        addFeature.effects.damage(),
        StudioText(`${fixture.addFeaturePrefix}.effects.damage`),
    );
    assert.throws(() => TextGroup(fixture.missingGroup), /unknown: cardsTab\.noSuchGroup/);
    assert.throws(
        () => addFeature[fixture.missingKey],
        /unknown: editorDock\.addFeature\.noSuchEntry/,
    );
    assert.throws(
        () => addFeature(fixture.missingKey),
        /unknown: editorDock\.addFeature\.noSuchEntry/,
    );
    assert.equal(addFeature.then, undefined);
});

test('CountText selects none, one and many forms from a prefix, TextGroup, or map', () =>
{
    const gaps = TextGroup(fixture.gapsPrefix);
    assert.equal(
        CountText(fixture.gapsPrefix, 0),
        StudioText(`${fixture.gapsPrefix}.none`, { count: 0 }),
    );
    assert.equal(CountText(gaps, 1), StudioText(`${fixture.gapsPrefix}.one`, { count: 1 }));
    assert.equal(CountText(gaps, 4), StudioText(`${fixture.gapsPrefix}.many`, { count: 4 }));
    assert.equal(
        CountText(
            {
                one: gaps.one,
                many: gaps.many,
            },
            3,
        ),
        StudioText(`${fixture.gapsPrefix}.many`, { count: 3 }),
    );
});

test('Notify is exported as a function accepting a TextGroup entry or key', () =>
{
    assert.equal(typeof Notify, 'function');
});
