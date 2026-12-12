// What is wrong with a game file's feature switches and start mode. Each problem is the
// { path, msg } shape content validation reports.
import { FillTemplate } from '../../runtime/textTemplate.js';
import { EffectiveGame } from './featureGraph.js';
import { FeatureSwitches, IsFeatureOn, StartModeId } from './featureState.js';

function problem(
    path,
    template,
    values,
)
{
    return {
        path,
        msg: FillTemplate(template, values),
    };
}

function pathOf(registry, ...parts)
{
    return [
        registry.problemRoot,
        registry.stateKey,
        ...parts,
    ].join(registry.separators.path);
}

function switchProblems(registry, game)
{
    const { messages } = registry;
    const enabled = FeatureSwitches(registry, game)[registry.enabledKey] ?? {};

    return Object.entries(enabled).flatMap(([featureId, value]) =>
    {
        const path = pathOf(
            registry,
            registry.enabledKey,
            featureId,
        );
        const feature = registry.byId.get(featureId);
        if (!feature)
        {
            return [problem(
                path,
                messages.unknownFeature,
                { id: featureId },
            )];
        }

        return feature.locked && value === false
            ? [problem(
                path,
                messages.lockedFeature,
                { id: featureId },
            )]
            : [];
    });
}

function modeProblems(registry, game)
{
    const { messages } = registry;
    const modeId = StartModeId(registry, game);
    const mode = registry.startModes.modes[modeId];
    const path = pathOf(registry, registry.startModeKey);
    if (!mode)
    {
        return [problem(
            path,
            messages.unknownMode,
            { id: modeId },
        )];
    }

    return (mode.needs ?? [])
        .filter((featureId) =>
        {
            return !IsFeatureOn(
                registry,
                game,
                featureId,
            );
        })
        .map((featureId) =>
        {
            return problem(
                path,
                messages.modeNeeds,
                {
                    id: modeId,
                    what: registry.byId.get(featureId)[registry.keys.name],
                },
            );
        });
}

function fightValueProblems(
    registry,
    game,
    content,
    settingId,
)
{
    const { messages } = registry;
    const mode = registry.startModes.modes[StartModeId(registry, game)];
    const setting = mode.settings[settingId];
    const chosen = FeatureSwitches(registry, game)[mode.settingsKey]?.[settingId];
    const path = pathOf(
        registry,
        mode.settingsKey,
        settingId,
    );
    if (!chosen)
    {
        return [problem(
            path,
            messages.noFightValue,
            { what: setting[registry.keys.name] },
        )];
    }
    const known = content?.[setting[registry.keys.contentKey]];
    const found = !Array.isArray(known) || known.some((item) =>
    {
        return item[registry.keys.id] === chosen;
    });

    return found
        ? []
        : [problem(
            path,
            messages[setting.unknownMessage],
            { id: chosen },
        )];
}

function fightProblems(
    registry,
    game,
    content,
)
{
    const mode = registry.startModes.modes[StartModeId(registry, game)];
    if (!mode?.settings)
    {
        return [];
    }

    return Object.keys(mode.settings).flatMap((settingId) =>
    {
        return fightValueProblems(
            registry,
            game,
            content,
            settingId,
        );
    });
}

function entryProblems(registry, game)
{
    const effective = EffectiveGame(registry, game);
    const entry = effective[registry.keys.entry];
    if (!effective.scenes || effective.scenes[entry])
    {
        return [];
    }

    return [
        problem(
            pathOf(registry, registry.keys.entry),
            registry.messages.noEntry,
            { id: entry },
        ),
    ];
}

/**
 * Lists the problems in a game file's feature switches, start mode and single-fight settings.
 * @param {object} registry The normalized registry.
 * @param {object} game The game file.
 * @param {object} [content] The content bundle; with it the fight's ids must exist in it.
 * @returns {{path: string, msg: string}[]} One problem per mistake; empty is sound.
 */
export function FeatureProblems(
    registry,
    game,
    content = null,
)
{
    return [
        ...switchProblems(registry, game),
        ...modeProblems(registry, game),
        ...fightProblems(
            registry,
            game,
            content,
        ),
        ...entryProblems(registry, game),
    ];
}
