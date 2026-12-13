// Checks a content file's new text before it is saved, with the same checks the owner's tools use.
// Which folders have a check is in contentApi.json under validators; nothing is written here.
import { CheckSettingsFile, IsSettingsFile, ParseKeyedPath } from './lib/gameSettings.mjs';
import { join } from 'node:path';
import { catalogOf, loadPack, validateSheet } from './character-sheets.mjs';
import { CONTENT_API, ApiMessage } from './content-editor-config.mjs';

const FORWARD_SLASH = '/';

const CHECKS = {
    characterSheet: (root, rule, path, sheet) =>
    {
        const catalog = catalogOf(loadPack(join(root, rule.pack)));
        return validateSheet(sheet, path.split(FORWARD_SLASH).at(-1), catalog);
    },
};

function ruleFor(path)
{
    return CONTENT_API.validators.find((rule) => path.startsWith(`${rule.folder}${FORWARD_SLASH}`));
}

/** The problems with `text` as the file `path` ([] when it is clean or the file has no check). */
export function ValidateContentFile(root, path, text)
{
    const target = ParseKeyedPath(String(path));
    if (target.key === undefined && IsSettingsFile(target.file, root))
    {
        try
        {
            CheckSettingsFile(root, target.file, JSON.parse(text));
            return { problems: [] };
        }
        catch (error)
        {
            return { problems: [error.message] };
        }
    }
    const rule = ruleFor(String(path));
    if (!rule)
    {
        return { problems: [] };
    }
    let value;
    try
    {
        value = JSON.parse(text);
    }
    catch (error)
    {
        return { problems: [ApiMessage('notJson', { error: error.message })] };
    }
    return { problems: CHECKS[rule.check](root, rule, String(path), value) };
}
