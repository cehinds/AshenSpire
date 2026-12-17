import test from 'node:test';
import assert from 'node:assert/strict';
import fixture from './fixtures/inspector-layout.json' with { type: 'json' };
import config from '../tools/score-studio/studio/workspace/config/propertyLayout.json'
    with { type: 'json' };
import inspector from '../tools/score-studio/studio/workspace/config/inspector.json'
    with { type: 'json' };
import gallery from '../tools/score-studio/studio/workspace/config/galleryConfig.js';
import { GalleryKind } from '../tools/score-studio/workingContext.js';

const store = new Map();
globalThis.localStorage ??= {
    getItem: key => store.get(key) ?? null,
    setItem: (key, value) => store.set(key, String(value)),
    removeItem: key => store.delete(key),
};
globalThis.location ??= fixture.location;
globalThis.requestAnimationFrame ??= () => 0;
await import('../tools/score-studio/studio/cardEdit.js');
const { BlankCardDefaults } = await import('../tools/score-studio/studio/cardCommands.js');
const { state } = await import('../tools/score-studio/studio/studioState.js');
const { ScoreCardEntry } = await import('../tools/score-studio/studio/cardModel.js');
const ui = await import('../tools/score-studio/studio/workspace/inspector/inspectorState.js');
const model = await import(
    '../tools/score-studio/studio/workspace/inspector/propertyLayoutModel.js'
);
const scores = await import(
    '../tools/score-studio/studio/workspace/inspector/fieldContribution.js'
);
const { PreviewBatch } = await import(
    '../tools/score-studio/studio/workspace/inspector/batchCards.js'
);
const { SetLayoutName } = await import(
    '../tools/score-studio/studio/workspace/panels/panelsStore.js'
);
const { cases, rows, workspace, other } = fixture;
const { kinds } = gallery;
const card = { kind: kinds.card, id: fixture.card.id };
const gear = { kind: kinds.item, id: fixture.gear.key };
const record = { kind: kinds.character, id: fixture.record };

test(cases.move, () =>
{
    const [cost, rarity] = rows;
    const missing = { id: fixture.record };
    const saved = [{ id: rarity.id, hidden: true }, missing, rarity];
    const arranged = model.ArrangeGroups(rows, saved);
    assert.deepEqual(arranged.map(row => row.hidden), [true, false]);
    assert.deepEqual(model.MoveGroup(arranged, 0, 1).map(row => row.id), [cost.id, rarity.id]);
    assert.equal(arranged[0].id, rarity.id);
});

test(cases.persist, async () =>
{
    const group = config.scopes.primary;
    const groups = { [group]: model.ArrangeGroups(rows) };
    groups[group][0].hidden = true;
    const context = { workspace, kind: kinds.card };
    assert.ok(model.SaveLayout(context, { groups, pin: config.pin.retarget }));
    const reload = await import(
        '../tools/score-studio/studio/workspace/inspector/propertyLayoutModel.js?reload'
    );
    assert.equal(reload.PinPolicy(), config.pin.retarget);
    assert.equal(reload.LayoutFor(workspace, kinds.card)[group][0].hidden, true);
    assert.deepEqual(reload.LayoutFor(other, kinds.card), {});
    assert.deepEqual(reload.LayoutFor(workspace, kinds.item), {});
});

test(cases.fields, t =>
{
    t.after(() => SetLayoutName(null));
    const prior = ui.ShownFieldIds();
    const columns = inspector.sections[inspector.ids.basics].columnChoices[0];
    assert.ok(ui.SaveFieldLayout(workspace, rows, columns));
    SetLayoutName(workspace);
    assert.deepEqual(ui.ShownFieldIds(), rows.map(row => row.id));
    assert.equal(ui.SectionSettings(inspector.ids.basics).columns, columns);
    ui.SetShownFieldIds([rows[1].id]);
    SetLayoutName(other);
    assert.deepEqual(ui.ShownFieldIds(), prior);
    SetLayoutName(workspace);
    assert.deepEqual(ui.ShownFieldIds(), [rows[1].id]);
});

function select(entry)
{
    if (entry.kind === kinds.character)
    {
        ui.ShowInspectedRecord(entry.kind, entry.id);
        return;
    }
    ui.ShowInspectedKind(entry.kind === kinds.card ? GalleryKind.Cards : GalleryKind.Items);
}

function setup()
{
    state.cards = [fixture.card];
    state.items = [fixture.gear];
    state.selectedCardId = card.id;
    state.selectedItemKey = gear.id;
    select(card);
    ui.SetInspectorPin(ui.InspectorTarget());
}

test(cases.pin, () =>
{
    setup();
    for (const target of [gear, record, card])
    {
        const pin = ui.InspectorPin();
        assert.ok(ui.DeferBrowse(target));
        assert.deepEqual(ui.PendingSelection(), target);
        assert.deepEqual(ui.InspectorTarget(), pin);
        assert.ok(ui.SelectForEdit(target, select, true).changed);
        assert.deepEqual(ui.InspectorPin(), target);
        assert.equal(ui.PendingSelection(), null);
    }
    assert.ok(ui.SelectForEdit(gear, select, false).changed);
    assert.equal(ui.InspectorPin(), null);
    assert.deepEqual(ui.InspectorTarget(), gear);
});

test(cases.missing, () =>
{
    setup();
    ui.DeferBrowse(record);
    state.cards = [];
    assert.equal(ui.InspectorPin(), null);
    assert.equal(ui.PendingSelection(), null);
});

test(cases.score, () =>
{
    const definition = { ...BlankCardDefaults(), ...fixture.card };
    const scoring = structuredClone(state.scoring);
    Object.assign(scoring.costs.sp, fixture.cost);
    scoring.rarity.discount[definition.rarity] = fixture.discount;
    const snapshot = scores.CardScoreSnapshot(definition, scoring);
    const engine = ScoreCardEntry(definition, scoring);
    const [cost, rarity] = rows.map(row => scores.FieldContribution(row, snapshot));
    const next = { ...definition, id: fixture.record, staminaCost: fixture.cost.per };
    const sources = [definition, next];
    const [changed] = PreviewBatch(
        { kind: kinds.card, sources },
        {
            id: rows[0].id,
            fields: sources.map(source =>
                ({ value: source.staminaCost, text: String(source.staminaCost) })),
        },
        { value: fixture.cost.per, label: String(fixture.cost.per) },
    );
    assert.equal(changed.next.staminaCost, fixture.cost.per);
    assert.equal(definition.staminaCost, fixture.card.staminaCost);
    assert.equal(changed.source, definition);
    const previewed = scores.CardScoreSnapshot(changed.next, scoring);
    assert.equal(scores.FieldContribution(rows[0], previewed).value, fixture.cost.weight);
    assert.equal(cost.units, definition.staminaCost);
    assert.equal(cost.per, fixture.cost.per);
    assert.equal(cost.value, engine.parts.SP);
    assert.equal(cost.value, cost.units / cost.per * fixture.cost.weight);
    assert.equal(rarity.value, -fixture.discount);
    assert.equal(cost.value + rarity.value, engine.cp);
    for (const row of rows)
    {
        const text = scores.ContributionText(row, snapshot, row.weight.text);
        assert.ok(text.includes(config.words.pending));
        assert.ok(text.includes(String(engine.cp)));
    }
});
