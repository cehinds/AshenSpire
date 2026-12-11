// What is wrong with a game file's feature switches and start mode. Each problem is the
// { path, msg } shape content validation reports.
import { FillTemplate } from '../textTemplate.js';
import { EffectiveGame } from './featureGraph.js';
import {
    FeatureById,
    FeatureMessages,
    FeatureSwitches,
    IsFeatureOn,
    StartModeId,
    StartModes,
} from './featureState.js';

const PATH_ROOT = 'game.features';
const PATH_SEPARATOR = '.';
const ENABLED_KEY = 'enabled';
const START_MODE_KEY = 'startMode';
const ENTRY_KEY = 'entry';

function problem(path, template, values)
{
    return {
        path,
        msg: FillTemplate(template, values),
    };
}

function switchProblems(game)
{
    const messages = FeatureMessages();
    const enabled = FeatureSwitches(game)[ENABLED_KEY] ?? {};

    return Object.entries(enabled).flatMap(([featureId, value]) =>
    {
        const path = [PATH_ROOT, ENABLED_KEY, featureId].join(PATH_SEPARATOR);
        const feature = FeatureById(featureId);
        if (!feature)
        {
            return [problem(path, messages.unknownFeature, { id: featureId })];
        }

        return feature.locked && value === false
            ? [problem(path, messages.lockedFeature, { id: featureId })]
            : [];
    });
}

function modeProblems(game)
{
    const messages = FeatureMessages();
    const modeId = StartModeId(game);
    const mode = StartModes().modes[modeId];
    const path = [PATH_ROOT, START_MODE_KEY].join(PATH_SEPARATOR);
    if (!mode)
    {
        return [problem(path, messages.unknownMode, { id: modeId })];
    }

    return (mode.needs ?? [])
        .filter((featureId) =>
        {
            return !IsFeatureOn(game, featureId);
        })
        .map((featureId) =>
        {
            return problem(path, messages.modeNeeds, {
                id: modeId,
                what: FeatureById(featureId).name,
            });
        });
}

function fightValueProblem(game, content, settingId, setting)
{
    const messages = FeatureMessages();
    const mode = StartModes().modes[StartModeId(game)];
    const values = FeatureSwitches(game)[mode.settingsKey] ?? {};
    const path = [PATH_ROOT, mode.settingsKey, settingId].join(PATH_SEPARATOR);
    const chosen = values[settingId];
    if (!chosen)
    {
        return [problem(path, messages.noFightValue, { what: setting.name })];
    }
    const known = content?.[setting.contentKey];
    const found = !Array.isArray(known) || known.some((item) =>
    {
        return item.id === chosen;
    });
    const unknownTemplate = setting.contentKey === 'enemies'
        ? messages.unknownEnemy
        : messages.unknownCharacter;

    return found
        ? []
        : [problem(path, unknownTemplate, { id: chosen })];
}

function fightProblems(game, content)
{
    const mode = StartModes().modes[StartModeId(game)];
    if (!mode?.settings)
    {
        return [];
    }

    return Object.entries(mode.settings).flatMap(([settingId, setting]) =>
    {
        return fightValueProblem(game, content, settingId, setting);
    });
}

function entryProblems(game)
{
    const effective = EffectiveGame(game);
    const entry = effective[ENTRY_KEY];
    if (!effective.scenes || effective.scenes[entry])
    {
        return [];
    }

    return [
        problem(
            [PATH_ROOT, ENTRY_KEY].join(PATH_SEPARATOR),
            FeatureMessages().noEntry,
            { id: entry },
        ),
    ];
}

/**
 * Lists the problems in a game file's feature switches, start mode and single-fight settings.
 * @param {object} game The game file.
 * @param {object} [content] The content bundle; with it the fight's ids must exist in it.
 * @returns {{path: string, msg: string}[]} One problem per mistake; empty is sound.
 */
export function FeatureProblems(game, content = null)
{
    return [
        ...switchProblems(game),
        ...modeProblems(game),
        ...fightProblems(game, content),
        ...entryProblems(game),
    ];
}
