// What in the game's content still names a derived stat. A `statOf` formula is found the way the
// content door finds it (its dangling-key check, run with the stat gone); a `stat` value source is
// found by walking the content, since the door does not check its key.
import config from './attributeStatReferences.json' with { type: 'json' };
import { effectGrammarConfig } from '../../../src/content/generated/effectGrammarConfig.js';
import { validateContent } from '../../../src/model/validate.js';

function keyIn(message, template)
{
    const [before, after] = template.split(config.keyToken);
    const fits = message.startsWith(before) && message.includes(after, before.length);
    if (!fits)
    {
        return null;
    }
    return message.slice(before.length, message.indexOf(after, before.length));
}

function ownerOf(path)
{
    const parts = path.split(config.pathSplit);
    return {
        owner: parts.slice(config.firstIndex, config.ownerSegments).join(config.pathSplit),
        path: parts.slice(config.ownerSegments),
    };
}

/** The dangling stat keys a bundle has: { key, path, message }, one per content-door problem. */
export function DanglingStatKeys(bundle)
{
    const template = effectGrammarConfig.messages[config.danglingMessageKey];
    return validateContent(bundle).errors
        .map(problem => (
            {
                key: keyIn(problem.msg, template),
                path: problem.path,
                message: problem.msg,
            }
        ))
        .filter(found => found.key !== null);
}

function walkSources(value, statId, path, found)
{
    if (Object(value) !== value)
    {
        return;
    }
    const isSource = config.sourceKinds.includes(value[config.sourceField])
        && value[config.keyField] === statId;
    if (isSource)
    {
        found.push({
            kind: value[config.sourceField],
            path: path.join(config.pathSplit),
        });
    }
    Object.entries(value).forEach(([key, child]) =>
    {
        walkSources(child, statId, [...path, key], found);
    });
}

// A list of defs is walked by each def's id, so a path reads "cards.strike", not "cards.0".
function walkList(value, statId, key, found)
{
    if (!Array.isArray(value))
    {
        walkSources(value, statId, [key], found);
        return;
    }
    value.forEach((item, index) =>
    {
        const name = item?.id ?? index;
        walkSources(item, statId, [key, name], found);
    });
}

/**
 * Every place in the bundle that names the stat, as { owner, kind, path }. `bundle` is the game's
 * content with the live attributes in it; `table` is the derived-stat table the stat is gone from.
 */
export function StatReferencesInContent({
    statId,
    bundle,
    table,
})
{
    const without = {
        ...bundle,
        derivedStatRules: table,
    };
    const byValidator = DanglingStatKeys(without)
        .filter(found => found.key === statId)
        .map(found => (
            {
                kind: config.statOfSource,
                path: found.path,
            }
        ));
    const walked = [];
    Object.entries(bundle)
        .filter(([key]) => !config.skippedBundleKeys.includes(key))
        .forEach(([key, value]) => walkList(value, statId, key, walked));
    const stats = walked.filter(found => found.kind === config.statSource);
    return [...byValidator, ...stats].map(found => (
        {
            kind: found.kind,
            ...ownerOf(found.path),
        }
    ));
}
