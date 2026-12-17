// The Features section's model: the rows to draw, what a switch would change, and the game file
// after a switch. Pure; the section draws it and the editor's store holds the file.
import {
    NormalizeRegistry,
    IsFeatureOn,
    StartModeId,
    SwitchPlan,
    WithFeatureSwitched,
    FeatureSwitches,
} from '../../../engine/core/features/featureState.js';
import {
    WithModeSetting,
    WithStartMode,
} from '../../../engine/core/features/featureEdit.js';
import { HiddenSectionIds } from '../../../engine/core/features/featureGraph.js';

/** Prepares the registry JSON the section loaded. */
export function FeaturesRegistry(raw)
{
    return NormalizeRegistry(raw);
}

function namesOf(registry, ids)
{
    return ids.map((id) =>
    {
        return registry.byId.get(id).name;
    });
}

function neededByIds(registry, featureId)
{
    return registry.features
        .filter((feature) =>
        {
            return feature.requires.includes(featureId);
        })
        .map((feature) =>
        {
            return feature.id;
        });
}

/**
 * One row per feature, in the registry's order.
 * @param {object} registry The normalized registry.
 * @param {object} game The game file.
 * @param {string[]} knownSectionIds The Game rules sections that exist; others are not listed.
 */
export function FeatureRows(registry, game, knownSectionIds)
{
    return registry.features.map((feature) =>
    {
        return {
            id: feature.id,
            name: feature.name,
            note: feature[registry.keys.note],
            on: IsFeatureOn(registry, game, feature.id),
            locked: feature.locked,
            requireNames: namesOf(registry, feature.requires),
            neededByNames: namesOf(registry, neededByIds(registry, feature.id)),
            sectionIds: feature.sections.filter((sectionId) =>
            {
                return knownSectionIds.includes(sectionId);
            }),
        };
    });
}

/**
 * What switching a feature would do: the names of the features that go with it, and whether
 * that needs a confirm (only a switch off that takes other features with it does).
 */
export function SwitchRequest(registry, game, featureId, enabled)
{
    const plan = SwitchPlan(registry, game, featureId, enabled);

    return {
        id: featureId,
        name: registry.byId.get(featureId).name,
        enabled,
        followNames: namesOf(registry, plan.follow),
        needsConfirm: !enabled && plan.follow.length > 0,
    };
}

/** The game file after the switch (with the features that follow it). */
export function ApplySwitch(registry, game, featureId, enabled)
{
    return WithFeatureSwitched(registry, game, featureId, enabled);
}

/** The start mode rows: the chosen mode, every mode, and the chosen mode's settings. */
export function StartModeView(registry, game)
{
    const modeId = StartModeId(registry, game);
    const modes = Object.entries(registry.startModes.modes).map(([id, mode]) =>
    {
        return {
            id,
            name: mode.name,
        };
    });
    const mode = registry.startModes.modes[modeId];
    const chosen = FeatureSwitches(registry, game)[mode?.settingsKey] ?? {};
    const settings = Object.entries(mode?.settings ?? {}).map(([id, setting]) =>
    {
        return {
            id,
            name: setting.name,
            value: chosen[id] ?? '',
        };
    });

    return {
        modeId,
        modes,
        settings,
    };
}

/** The game file after choosing a start mode. */
export function ApplyStartMode(registry, game, modeId)
{
    return WithStartMode(registry, game, modeId);
}

/** The game file after setting one value of the chosen start mode. */
export function ApplyModeSetting(registry, game, settingId, value)
{
    return WithModeSetting(
        registry,
        game,
        StartModeId(registry, game),
        settingId,
        value,
    );
}

/** The Game rules section ids hidden for this game file. */
export function HiddenSections(registry, game)
{
    return HiddenSectionIds(registry, game);
}

/**
 * Copies the feature switches of `next` onto the parsed game file the editor holds, so the file's
 * other keys and their order stay as they were.
 */
export function SyncSwitches(registry, target, next)
{
    const key = registry.stateKey;
    if (Object.hasOwn(next, key))
    {
        target[key] = next[key];
        return;
    }
    delete target[key];
}
