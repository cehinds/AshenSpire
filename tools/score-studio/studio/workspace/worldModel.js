import { contrastRatio, ResolveWorld } from '../../engineAdapter.js';
import settings from './worldStyles.json' with { type: 'json' };
import config from './authoring.json' with { type: 'json' };

const { words, preset, original } = settings;
const hex = new RegExp(settings.hexPattern);
const available = new Set(settings.choices.map(choice => choice.value));

function record(value)
{
    return value instanceof Object && !Array.isArray(value);
}

function filled(text)
{
    return String(text) === text && Boolean(text.trim());
}

function sceneIssues(scenes)
{
    const issues = [];
    for (const [key, path] of Object.entries(scenes))
    {
        if (!Object.hasOwn(settings.sceneLabels, key))
        {
            issues.push([words.invalidRole, key].join(config.space));
        }
        if (!available.has(path))
        {
            issues.push([settings.sceneLabels[key] ?? key, words.invalid].join(config.separator));
        }
    }
    return issues;
}

function paletteIssues(palette)
{
    const issues = [];
    for (const [key, value] of Object.entries(palette))
    {
        const label = settings.colors[key];
        if (!Object.hasOwn(settings.colors, key))
        {
            issues.push([words.invalidPalette, key].join(config.space));
        }
        else if (!filled(value) || !hex.test(value))
        {
            issues.push([words.invalidColor, label].join(config.space));
        }
    }
    if (!issues.length)
    {
        for (const pair of ContrastReport(palette))
        {
            if (!pair.pass)
            {
                issues.push([words.unreadable, pair.label, pair.minimum].join(config.separator));
            }
        }
    }
    return issues;
}

function profileIssues(profile)
{
    const { name, palette, acts, nodes, scenes, subtitle, tagline } = profile;
    const issues = [];
    const fields = [name, ...Object.values(acts)];
    for (const node of Object.values(nodes))
    {
        if (!record(node))
        {
            return [words.invalidProfile];
        }
        fields.push(...Object.values(node));
    }
    if (!profile.original)
    {
        fields.push(subtitle, tagline);
        const required = Object.keys(settings.colors);
        if (required.some(key => !Object.hasOwn(palette, key)))
        {
            issues.push(words.invalidProfile);
        }
        if (!scenes[settings.previewScene])
        {
            issues.push(words.sceneMissing);
        }
    }
    else
    {
        fields.push(subtitle ?? settings.dark.subtitle, tagline ?? settings.dark.tagline);
    }
    if (!fields.every(filled))
    {
        issues.push(words.required);
    }
    for (const [key, spec] of Object.entries(settings.options))
    {
        if (profile[key] != null && !spec.choices.some(choice => choice.value === profile[key]))
        {
            issues.push([words.invalidStyle, spec.label].join(config.space));
        }
    }
    const colors = profile.original
        ? { ...settings.dark.palette, ...palette }
        : palette;
    return [...issues, ...sceneIssues(scenes), ...paletteIssues(colors)];
}

/** Start from a file read through ContentApi. Original always means inherit the game. */
export function ReadWorlds(text)
{
    const saved = JSON.parse(text).components.worldStyles;
    const profiles = saved?.profiles ?? {};
    profiles[preset] ??= structuredClone(settings.defaults);
    return {
        $note: settings.note,
        ...saved,
        profiles,
        active: saved?.active ?? original,
    };
}

/** Return the game's built-in names for the untouched original or one of its variants. */
export function OriginalWorld(text)
{
    const { actNames, nodeTypes } = JSON.parse(text).components;
    const nodes = {};
    for (const [kind, { name, blurb }] of Object.entries(nodeTypes ?? {}))
    {
        if (name && blurb)
        {
            nodes[kind] = { name, blurb };
        }
    }
    return { ...settings.dark, acts: actNames ?? {}, nodes };
}

/** Materialize inherited values for controls while keeping the source sparse. */
export function EffectiveWorld(worlds, base)
{
    const world = ResolveWorld(worlds);
    if (!world?.original)
    {
        return world;
    }
    const nodes = structuredClone(base.nodes);
    for (const [kind, labels] of Object.entries(world.nodes))
    {
        nodes[kind] = { ...nodes[kind], ...labels };
    }
    return {
        ...base,
        ...world,
        nodes,
        acts: { ...base.acts, ...world.acts },
        palette: { ...base.palette, ...world.palette },
    };
}

/** Duplicate an independent snapshot or create a variant with local overrides only. */
export function DuplicateWorld(worlds, linked = false)
{
    const source = ResolveWorld(worlds);
    let index = 1;
    let key;
    let name;
    const names = new Set(Object.values(worlds.profiles).map(profile => profile?.name));
    do
    {
        key = settings.copyPrefix + index;
        name = [
            source?.name ?? words.original,
            linked ? words.variant : words.copyName,
            index,
        ].join(config.space);
        index++;
    }
    while (Object.hasOwn(worlds.profiles, key) || names.has(name));

    const clone = structuredClone(source ?? { original: true });
    delete clone.inherits;
    worlds.profiles[key] = linked && source
        ? { name, inherits: worlds.active }
        : { ...clone, name };
    worlds.active = key;
}

/** Candidates cannot descend from the current profile, even transitively. */
export function WorldBases({ profiles, active })
{
    const others = { ...profiles };
    delete others[active];
    return [
        { value: original, label: words.original },
        ...Object.entries(others)
            .filter(([key]) => ResolveWorld({ profiles: others }, key))
            .map(([value, profile]) => ({ value, label: profile.name })),
    ];
}

/** A sparse variant keeps its local edits when the designer changes its parent. */
export function RebaseWorld(worlds, parent)
{
    const draft = worlds.profiles[worlds.active];
    if (!draft || !WorldBases(worlds).some(item => item.value === parent))
    {
        throw new Error(words.broken);
    }
    if (parent === original)
    {
        delete draft.inherits;
        draft.original = true;
    }
    else
    {
        draft.inherits = parent;
        delete draft.original;
    }
}

/** Assign the Daybreak defaults only to unmapped screens, preserving inherited artwork. */
export function FillWorldScenes(worlds)
{
    const world = ResolveWorld(worlds);
    if (!world)
    {
        return;
    }
    const draft = worlds.profiles[worlds.active];
    for (const [key, path] of Object.entries(settings.defaults.scenes))
    {
        if (!world.scenes[key])
        {
            draft.scenes ??= {};
            draft.scenes[key] = path;
        }
    }
}

/** Find the winning scene in an override chain. */
export function SceneSource(worlds, key)
{
    const seen = new Set();
    let id = worlds.active;
    while (id && !seen.has(id))
    {
        seen.add(id);
        const profile = worlds.profiles[id];
        if (profile?.scenes?.[key])
        {
            return profile.name;
        }
        id = profile?.inherits;
    }
    return words.original;
}

/** Report every contrast pair using the same threshold as Save. */
export function ContrastReport(palette)
{
    return settings.contrast.map(([fg, bg, minimum]) =>
    {
        const valid = [palette[fg], palette[bg]].every(value => filled(value) && hex.test(value));
        const ratio = valid
            ? contrastRatio(palette[fg], palette[bg])
            : 0;
        return {
            label: settings.colors[fg] + words.contrastJoin + settings.colors[bg],
            minimum,
            ratio: ratio.toFixed(settings.precision),
            pass: ratio >= minimum,
        };
    });
}

/** Refuse invalid names, cycles, missing assets, malformed overrides and unreadable colors. */
export function WorldProblems(worlds)
{
    if (!record(worlds?.profiles))
    {
        return [words.invalidProfile];
    }
    const { profiles, active } = worlds;
    const names = new Set([words.original.toLowerCase()]);
    const problems = [];
    if (active !== original && !Object.hasOwn(profiles, active))
    {
        problems.push(words.unknown);
    }
    for (const [key, draft] of Object.entries(profiles))
    {
        const groups = [draft?.nodes, draft?.acts, draft?.scenes, draft?.palette];
        if (!filled(key) || !record(draft) || groups.some(group => group != null && !record(group)))
        {
            problems.push(words.invalidProfile);
            continue;
        }
        const resolved = ResolveWorld(worlds, key);
        if (!resolved)
        {
            problems.push([key, words.broken].join(config.separator));
            continue;
        }
        const name = filled(draft.name) ? draft.name.trim().toLowerCase() : null;
        if (!name || names.has(name))
        {
            problems.push(words.required);
        }
        names.add(name);
        for (const issue of profileIssues(resolved))
        {
            problems.push([draft.name ?? key, issue].join(config.separator));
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
