// tools/versioning/versionText.mjs - versioning helpers: config messages and JSON reads.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import config from './versioningConfig.json' with { type: 'json' };

/**
 * Fills a config message: each token key in values is replaced by its value.
 * @param {string} template The message with {tokens}.
 * @param {object} values Token to text.
 * @returns {string} The filled message.
 */
export function FillText(template, values)
{
    return Object.entries(values).reduce((message, [token, value]) =>
    {
        return message.replaceAll(token, String(value));
    }, template);
}

/**
 * Reads a JSON file under the repository root.
 * @param {string} root The repository root.
 * @param {string} file The path from the root.
 * @returns {object} The parsed JSON.
 */
export function ReadRootJson(root, file)
{
    return JSON.parse(readFileSync(join(root, file), config.encoding));
}
