import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';
import fixture from './fixtures/sprite-source-store.json' with { type: 'json' };
import config from '../tools/score-studio/studio/workspace/sprites/spriteStudioConfig.json' with {
    type: 'json',
};
import { ResolveSpriteRigSelection } from '../src/model/spriteRigOverrides.js';
import {
    SerializeSpriteRigTable,
} from '../tools/score-studio/studio/workspace/sprites/spriteCatalogModel.js';

const sourceConfig = JSON.parse(
    readFileSync(new URL(fixture.sourceConfigPath, import.meta.url), fixture.encoding),
);

function plain(value)
{
    return JSON.parse(JSON.stringify(value));
}

function harness(stock = fixture.stock)
{
    const source = readFileSync(fixture.sourcePath, fixture.encoding);
    const sandbox = {
        config,
        sourceConfig,
        SerializeSpriteRigTable,
        RigSelection: ResolveSpriteRigSelection,
        DefaultActorGroups: () => ({}),
        DefaultActorId: () => fixture.actor,
        StockRigLoaded: () => true,
        StockRigOverrides: () => stock,
        DebugProtocol: () => ({}),
        SpritePlayerSources: () => ({ Profiles: classId => fixture.profiles[classId] || [] }),
        BuildSpriteRigDiff: () => [],
        playDebugConfig: {},
    };
    const executable = source.replace(
        new RegExp(fixture.importPattern, fixture.patternFlags),
        fixture.empty,
    ).replace(new RegExp(fixture.exportPattern, fixture.patternFlags), fixture.empty);
    vm.runInNewContext(executable + fixture.expose, sandbox);
    const api = sandbox.api;
    const owner = {};
    const context = {
        classId: fixture.classId,
        assembly: { heldFrames: { [fixture.offensive]: {} } },
        resources: { decoded: { url: fixture.blob } },
    };
    api.SelectSpriteActor(fixture.actor, fixture.attack);
    api.SetSpritePreviewSource(owner, {
        actorId: fixture.actor,
        context,
        defaults: { groups: fixture.groups, aliases: fixture.aliases },
    });
    return { api, owner, context };
}

function assertNoMetadata(table)
{
    const encoded = JSON.stringify(table);
    for (const name of fixture.metadataNames)
    {
        assert.equal(encoded.includes(name), false);
    }
}

test(fixture.titles.scalar, () =>
{
    const { api } = harness();
    api.MutateActorRig(draft =>
    {
        draft.combatScale = fixture.changedScale;
    });
    const table = api.CurrentSpriteRigTable();
    assert.equal(table.actors[fixture.actor].combatScale, fixture.changedScale);
    assert.deepEqual(Object.keys(table.actors[fixture.actor].groups), []);
    assert.equal(api.ActiveSpriteGroup().groupOrigin, sourceConfig.groupOrigins.virtual);
    assertNoMetadata(table);
});

test(fixture.titles.materialize, () =>
{
    const { api } = harness();
    api.MutateActorRig(
        draft =>
        {
            draft.groups[fixture.attack].frames[fixture.zero].scale = fixture.one;
        },
        fixture.actor,
        { materializeGroupId: fixture.attack, classId: fixture.classId },
    );
    const table = api.CurrentSpriteRigTable();
    assert.deepEqual(Object.keys(table.actors[fixture.actor].groups), [fixture.attack]);
    assert.equal(
        table.actors[fixture.actor].groups[fixture.attack].frames[fixture.zero].file,
        fixture.groups[fixture.attack].frames[fixture.zero].file,
    );
    assert.equal(api.ActiveSpriteGroup().groupOrigin, sourceConfig.groupOrigins.actor);
    assert.equal(api.ActiveSpriteGroup().defaultAliases, null);
    assertNoMetadata(table);
});

test(fixture.titles.explicit, () =>
{
    const stock = plain(fixture.stock);
    stock.actors[fixture.actor] = { groups: { [fixture.attack]: fixture.groups[fixture.attack] } };
    stock.classes[fixture.classId] = { groups: { [fixture.sweep]: fixture.groups[fixture.sweep] } };
    const { api } = harness(stock);
    assert.equal(
        api.ActiveSpriteGroup(fixture.classId).groupOrigin,
        sourceConfig.groupOrigins.actor,
    );
    assert.equal(
        api.SpriteGroupSelection(fixture.actor, fixture.sweep, { classId: fixture.classId })
            .groupOrigin,
        sourceConfig.groupOrigins.class,
    );
    assert.equal(
        api.SpriteGroupSelection(fixture.actor, fixture.held, { classId: fixture.classId })
            .groupOrigin,
        sourceConfig.groupOrigins.virtual,
    );
});

test(fixture.titles.inheritance, () =>
{
    const stock = plain(fixture.stock);
    stock.classes[fixture.classId] = {
        combatScale: fixture.scale,
        groups: { [fixture.classGroup]: fixture.groups[fixture.attack] },
    };
    stock.actors[fixture.actor] = {
        combatScale: fixture.scale,
        groups: { [fixture.actorGroup]: fixture.groups[fixture.sweep] },
    };
    const { api } = harness(stock);
    api.MutateActorRig(
        draft =>
        {
            draft.anchorX = fixture.one;
        },
        fixture.actor,
        { classId: fixture.classId },
    );
    const actor = api.CurrentSpriteRigTable().actors[fixture.actor];
    assert.equal(actor.combatScale, fixture.scale);
    assert.deepEqual(Object.keys(actor.groups).sort(), [fixture.actorGroup, fixture.classGroup]);
    api.ApplyCalibrationToClassDefault(fixture.classId, fixture.actor);
    const inherited = api.CurrentSpriteRigTable().classes[fixture.classId];
    assert.deepEqual(Object.keys(inherited.groups).sort(), [
        fixture.actorGroup,
        fixture.classGroup,
    ]);
    api.ResetActorRig();
    const selection = api.SpriteGroupSelection(fixture.actor, fixture.classGroup, {
        classId: fixture.classId,
    });
    assert.equal(selection.groupOrigin, sourceConfig.groupOrigins.class);
    assertNoMetadata(api.CurrentSpriteRigTable());
});

test(fixture.titles.history, () =>
{
    const { api } = harness();
    api.ApplyCalibrationToClassDefault(fixture.classId);
    assert.deepEqual(Object.keys(api.CurrentSpriteRigTable().classes[fixture.classId].groups), []);
    api.MutateActorRig(
        () =>
        {},
        fixture.actor,
        { materializeGroupId: fixture.attack },
    );
    assert.equal(api.ActiveSpriteGroup().groupOrigin, sourceConfig.groupOrigins.actor);
    api.UndoSpriteStudio();
    assert.equal(api.ActiveSpriteGroup().groupOrigin, sourceConfig.groupOrigins.virtual);
    api.RedoSpriteStudio();
    assert.equal(api.ActiveSpriteGroup().groupOrigin, sourceConfig.groupOrigins.actor);
    api.ResetActorRig();
    assert.equal(api.ActiveSpriteGroup().groupOrigin, sourceConfig.groupOrigins.virtual);
    assertNoMetadata(api.CurrentSpriteRigTable());
});

test(fixture.titles.owner, () =>
{
    const { api, owner } = harness();
    let notifications = fixture.zero;
    api.SubscribeSpriteStudio(() =>
    {
        notifications++;
    });
    const replacement = {};
    const context = { classId: fixture.otherClass };
    api.SetSpritePreviewSource(replacement, {
        actorId: fixture.actor,
        context,
        defaults: { groups: fixture.groups, aliases: fixture.aliases },
    });
    api.ClearSpritePreviewSource(owner);
    assert.equal(api.ActiveSpriteGroup().sourceContext, context);
    assert.equal(notifications, fixture.zero);
    api.ClearSpritePreviewSource(replacement);
    assert.equal(api.ActiveSpriteGroup().sourceContext, null);
    assert.equal(notifications, fixture.zero);
});

test(fixture.titles.profiles, () =>
{
    const { api } = harness();
    api.PatchSpriteUi({
        previewProfileId: fixture.profile,
        previewOriginStance: fixture.offensive,
    });
    assert.equal(api.SpriteStudioState().previewProfileId, fixture.profile);
    assert.equal(api.SpriteStudioState().previewOriginStance, fixture.offensive);
    api.PatchSpriteUi({ previewProfileId: fixture.invalid, previewOriginStance: fixture.invalid });
    assert.equal(api.SpriteStudioState().previewProfileId, fixture.starter);
    assert.equal(api.SpriteStudioState().previewOriginStance, null);
    api.PatchSpriteUi({ playing: true, previewProfileId: fixture.profile });
    api.SelectSpriteActor(fixture.otherActor);
    assert.equal(api.SpriteStudioState().previewProfileId, fixture.empty);
    assert.equal(api.SpriteStudioState().previewOriginStance, null);
    assert.equal(api.SpriteStudioState().playing, false);
    api.PatchSpriteUi({ previewProfileId: fixture.profile });
    assert.equal(api.SpriteStudioState().previewProfileId, fixture.starter);
    assert.equal(api.ActiveSpriteGroup().sourceContext, null);
});

test(fixture.titles.revision, () =>
{
    const { api } = harness();
    const initial = api.SpriteStudioState().playbackRevision;
    api.PatchSpriteUi({ playing: true });
    api.PatchSpriteUi({ frameIndex: fixture.zero });
    api.PatchSpriteUi({ frameIndex: fixture.zero });
    const explicit = api.SpriteStudioState().playbackRevision;
    assert.equal(explicit, initial + fixture.one + fixture.two);
    api.PatchSpritePlaybackFrame(fixture.one);
    api.PatchSpriteUi({ speed: fixture.two, zoom: fixture.zoom, sourceStatus: fixture.status });
    assert.equal(api.SpriteStudioState().playbackRevision, explicit);
    assert.equal(api.SpriteStudioState().frameIndex, fixture.one);
    for (const key of sourceConfig.playbackBoundaryKeys)
    {
        const before = api.SpriteStudioState().playbackRevision;
        api.PatchSpriteUi({ [key]: api.SpriteStudioState()[key] });
        assert.equal(api.SpriteStudioState().playbackRevision, before + fixture.one);
    }
});

test(fixture.titles.authoring, () =>
{
    const { api } = harness();
    const operations = [
        () =>
            api.MutateActorRig(() =>
            {}),
        () => api.ApplyCalibrationToClassDefault(fixture.classId),
        () => api.UndoSpriteStudio(),
        () => api.RedoSpriteStudio(),
        () => api.ResetActorRig(),
    ];
    for (const operation of operations)
    {
        api.PatchSpriteUi({ playing: true });
        const before = api.SpriteStudioState().playbackRevision;
        operation();
        assert.equal(api.SpriteStudioState().playing, false);
        assert.equal(api.SpriteStudioState().playbackRevision, before + fixture.one);
    }
});

test(fixture.titles.lineup, () =>
{
    const { api, context } = harness();
    api.MutateActorRig(
        () =>
        {},
        fixture.actor,
        { materializeGroupId: fixture.attack },
    );
    const active = api.ActiveSpriteGroup();
    const lineup = api.SpriteGroupSelection(fixture.actor, fixture.attack);
    assert.equal(active.groupOrigin, lineup.groupOrigin);
    assert.equal(lineup.sourceContext, context);
    assert.equal(lineup.defaultAliases, null);
    const stock = api.SpriteGroupSelection(fixture.actor, fixture.attack, { compareStock: true });
    assert.equal(stock.groupOrigin, sourceConfig.groupOrigins.virtual);
    assert.deepEqual(plain(stock.defaultAliases), fixture.aliases[fixture.attack]);
});
