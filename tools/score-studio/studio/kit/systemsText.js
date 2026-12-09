// tools/score-studio/studio/kit/systemsText.js — dot-path text and template reader for
// Dynamic Systems Studio labels, tooltips, toasts, and component display names.
import systemsText from '../../studioText/systemsStudio.json' with { type: 'json' };

const TOKEN_PATTERN = /\{([A-Za-z0-9_]+)\}/g;

function resolvePath(root, dottedPath)
{
    let cursor = root;
    for (const part of String(dottedPath || '').split('.'))
    {
        if (!cursor || typeof cursor !== 'object' || !Object.hasOwn(cursor, part))
        {
            return null;
        }
        cursor = cursor[part];
    }
    return cursor;
}

/** Reads a text entry from `studioText/systemsStudio.json` and fills `{token}` placeholders. */
export function SystemsText(dottedPath, tokens = null)
{
    const raw = resolvePath(systemsText, dottedPath);
    if (typeof raw !== 'string')
    {
        return String(dottedPath ?? '');
    }
    if (!tokens || typeof tokens !== 'object')
    {
        return raw;
    }
    return raw.replace(
        TOKEN_PATTERN,
        (match, key) => (
            Object.hasOwn(tokens, key)
                ? String(tokens[key])
                : match
        ),
    );
}

/** The text entries under a dotted path, as an object of strings (empty when there are none). */
export function SystemsTextGroup(dottedPath)
{
    const group = resolvePath(systemsText, dottedPath);
    return Object(group) === group
        ? group
        : {};
}

/** Resolves a display name for a UI component id from `studioText/systemsStudio.json`. */
export function SystemsComponentLabel(componentId)
{
    const map = systemsText.uiLayout?.componentNames || {};
    return Object.hasOwn(map, componentId)
        ? map[componentId]
        : String(componentId || '');
}
