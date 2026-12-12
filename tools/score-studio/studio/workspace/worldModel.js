import { contrastRatio } from '../../../../src/framework/validate.js';
import settings from './worldStyles.json' with { type: 'json' };
import config from './authoring.json' with { type: 'json' };

const { words, preset, original } = settings;

/** Start from a file read through ContentApi. Original always means inherit the game. */
export function ReadWorlds(text)
{
    const saved = JSON.parse(text).components.worldStyles;
    const profiles = saved?.profiles ?? {};
    profiles[preset] ??= structuredClone(settings.defaults);
    return { $note: settings.note, profiles, active: saved?.active ?? original };
}

export function DuplicateWorld(worlds)
{
    const clone = structuredClone(worlds.profiles[worlds.active]);
    let index = 1;
    while (worlds.profiles[settings.copyPrefix + index])
    {
        index++;
    }
    clone.name = [clone.name, words.copy, index].join(config.space);
    worlds.active = settings.copyPrefix + index;
    worlds.profiles[worlds.active] = clone;
}

export function WorldProblems(worlds)
{
    const names = new Set();
    const problems = [];
    for (const profile of Object.values(worlds.profiles))
    {
        const { palette, scenes, name, subtitle, tagline, acts, nodes } = profile;
        const fields = [name, subtitle, tagline, ...Object.values(acts),
            ...Object.values(nodes).flatMap(node => [node.name, node.blurb])];
        if (fields.some(value => !value.trim()) || names.has(name.trim().toLowerCase()))
        {
            problems.push(words.required);
        }
        names.add(name.trim().toLowerCase());
        if (Object.values(scenes).some(path => !settings.choices.some(item => item.value === path)))
        {
            problems.push(words.invalid);
        }
        for (const [fg, bg, minimum] of settings.contrast)
        {
            if (contrastRatio(palette[fg], palette[bg]) < minimum)
            {
                problems.push([name, words.unreadable, settings.colors[fg],
                    settings.colors[bg], minimum].join(config.separator));
            }
        }
    }
    return problems;
}

/** Use the content editor's optimistic revision guard, build and read-back path. */
export async function SaveWorlds(api, base, worlds)
{
    const issues = WorldProblems(worlds);
    if (issues.length)
    {
        throw new Error(issues.join(config.line));
    }
    const document = JSON.parse(base);
    document.components.worldStyles = worlds;
    const text = JSON.stringify(document, null, config.indent) + config.line;
    const result = await api.SaveFile(settings.path, text, base);
    const saved = await api.ReadFile(settings.path);
    if (saved !== text)
    {
        throw new Error(words.mismatch);
    }
    return { saved, rebuildError: result.rebuildError };
}

export function WorldContrast(palette)
{
    const [[fg, bg]] = settings.contrast;
    return contrastRatio(palette[fg], palette[bg]).toFixed(settings.precision);
}
