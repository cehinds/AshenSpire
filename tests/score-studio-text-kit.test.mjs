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

test('TextGroup resolves keys named apply and name instead of Function properties', () =>
{
    const actions = TextGroup('weightsTab.actions');
    const popover = TextGroup('contextMenu.weightPopover');
    const basics = TextGroup('cardsTab.basics');
    const commands = TextGroup(fixture.commandsPrefix);
    assert.equal(actions.apply(), StudioText('weightsTab.actions.apply'));
    assert.equal(popover.apply(), StudioText('contextMenu.weightPopover.apply'));
    assert.equal(basics.name(), StudioText('cardsTab.basics.name'));
    assert.throws(() => commands.apply, /unknown: cardsTab\.cardCommands\.apply/);
    assert.throws(() => commands.name, /unknown: cardsTab\.cardCommands\.name/);
});

test('TextGroup rejects $note and non-string lookups; CountText rejects missing map forms', () =>
{
    const addFeature = TextGroup(fixture.addFeaturePrefix);
    assert.throws(() => addFeature.$note, /unknown/);
    assert.throws(() => addFeature('$note'), /unknown/);
    assert.throws(() => addFeature('effects.$note'), /unknown/);
    assert.throws(() => addFeature(undefined), /unknown/);
    assert.throws(() => CountText({}, 2), /unknown/);
    assert.throws(() => CountText(null, 1), /unknown/);
});
