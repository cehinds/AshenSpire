import config from './story.json' with { type: 'json' };

const { words } = config;

function text(value)
{
    return typeof value === typeof '' && Boolean(value.trim());
}

function issue(...parts)
{
    return parts.join(words.separator);
}

function hasFields(scene)
{
    return text(scene?.id)
        && typeof scene.title === typeof ''
        && typeof scene.text === typeof ''
        && Array.isArray(scene.choices)
        && scene.choices.every(choice =>
            typeof choice?.label === typeof '' && typeof choice?.to === typeof '');
}

function sceneIssues(scenes, ids)
{
    const issues = [];
    for (const scene of scenes)
    {
        const name = scene.title || scene.id;
        if (!text(scene.title) || !text(scene.text))
        {
            issues.push(issue(name, words.titleRequired));
        }
        scene.choices.forEach((choice, index) =>
        {
            const location = issue(name, words.choice, index + 1);
            if (!text(choice.label) || !text(choice.to))
            {
                issues.push(issue(location, words.badChoice));
            }
            else if (!ids.has(choice.to))
            {
                issues.push(issue(location, words.missing, choice.to));
            }
        });
    }
    return issues;
}

export function StructureIssues(scenes)
{
    if (!Array.isArray(scenes) || !scenes.length)
    {
        return [words.empty];
    }
    const ids = new Set();
    for (const scene of scenes)
    {
        if (!hasFields(scene))
        {
            return [words.malformed];
        }
        if (ids.has(scene.id))
        {
            return [issue(words.unique, scene.id)];
        }
        ids.add(scene.id);
    }
    return [];
}

export function ValidateStory({ settings })
{
    const { scenes, title, ink } = settings;
    const issues = StructureIssues(scenes);
    if (!issues.length)
    {
        const ids = new Set(scenes.map(scene => scene.id));
        issues.push(...sceneIssues(scenes, ids));
    }
    if (!text(title))
    {
        issues.push(words.invalidTitle);
    }
    if (!/^#[\da-f]{6}$/i.test(ink))
    {
        issues.push(words.invalidInk);
    }
    return issues;
}

// Each session reads a frozen-in-time route map. Disabling the journal keeps no trail.
export function BeginStory(scenes, journal)
{
    const snapshot = structuredClone(scenes);
    const book = new Map(snapshot.map(scene => [scene.id, scene]));
    const trail = [];
    let current = snapshot[0];
    return {
        scene: () => current,
        history: () => trail.slice(),
        choose(index)
        {
            const choice = current.choices[index];
            if (!choice || !book.has(choice.to))
            {
                return false;
            }
            if (journal)
            {
                trail.push({ scene: current, choice });
            }
            current = book.get(choice.to);
            return true;
        },
        revisit(index)
        {
            if (!journal?.backtrack || !Number.isInteger(index) || !trail[index])
            {
                return false;
            }
            current = trail[index].scene;
            trail.length = index;
            return true;
        },
        restart()
        {
            trail.length = 0;
            current = snapshot[0];
        },
    };
}
