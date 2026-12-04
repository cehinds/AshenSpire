// Reads a Deployable Lists word from studioText. `Words` mirrors studioText/deployLists.json with
// every word replaced by its key path, so code names a word as Words.topbar.newBranch and
// DeployText(Words.topbar.newBranch, { tokens }) fills it: no key is ever a string in code.
import topbarConfig from './deployTopbar.json' with { type: 'json' };
import deployListsText from '../studioText/deployLists.json' with { type: 'json' };
import { StudioText } from '../studioText.js';
import { PluralPick } from './kit/plural.js';

const NOTE_PREFIX = topbarConfig.notePrefix;

function keyTree(node, path)
{
    const tree = {};
    for (const [key, value] of Object.entries(node))
    {
        if (key.startsWith(NOTE_PREFIX))
        {
            continue;
        }
        const keyPath = [
            ...path,
            key,
        ];
        tree[key] = value && typeof value === typeof node
            ? keyTree(value, keyPath)
            : keyPath;
    }
    return tree;
}

export const Words = keyTree(deployListsText, []);

/** The word at `path` (an array of keys under the deployLists area); `tokens` fill {names}. */
export function DeployText(path, tokens)
{
    const key = [
        topbarConfig.textRoot,
        ...path,
    ].join(topbarConfig.keySeparator);
    return StudioText(key, tokens);
}

/** A copy of a Words subtree with every key path replaced by its word. */
export function ResolveWords(tree)
{
    const resolved = {};
    for (const [key, value] of Object.entries(tree))
    {
        resolved[key] = Array.isArray(value)
            ? DeployText(value)
            : ResolveWords(value);
    }
    return resolved;
}

/** The plural-aware word: `words` holds a `one` and an `other` subtree; the count picks one. */
export function DeployPluralText(words, count, tokens)
{
    return DeployText(
        PluralPick(words, count),
        {
            ...tokens,
            count,
        },
    );
}
