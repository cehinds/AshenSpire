// One tag as a .json file: validate a file's text against the rules in config, offer a tag as a
// download, and ask for a file. The words, limits and file settings come from customTags.json.
import { FillTemplate } from '../../../src/model/textTemplate.js';
import { DomEvent } from '../studio/kit/dom.js';

function typeProblem(value, rules, words)
{
    for (const key of rules.required)
    {
        if (!value[key])
        {
            return FillTemplate(words.jsonMissing, { key });
        }
    }
    const badText = rules.texts.find((key) => key in value && !isText(value[key]));
    const badList = rules.lists.find((key) => key in value && !Array.isArray(value[key]));
    const badKey = badText ?? badList;
    return badKey
        ? FillTemplate(words.jsonBadType, { key: badKey })
        : null;
}

function isText(value)
{
    return value === String(value);
}

/** { tag } for a valid tag object, else { error } naming the first problem. */
export function ReadTagJson(text, rules, words)
{
    let value = null;
    try
    {
        value = JSON.parse(text);
    }
    catch (failure)
    {
        return { error: FillTemplate(words.jsonUnreadable, { reason: failure.message }) };
    }
    if (!(value instanceof Object) || Array.isArray(value))
    {
        return { error: words.jsonNotObject };
    }
    const error = typeProblem(value, rules, words);
    return error
        ? { error }
        : { tag: value };
}

/** Offers `value` as a file download named `fileName`. */
export function DownloadJson(fileName, value, file)
{
    const text = JSON.stringify(value, null, file.indent) + file.trailingNewline;
    const link = document.createElement(file.anchorTag);
    link.href = URL.createObjectURL(new Blob([text], { type: file.mime }));
    link.download = fileName;
    document.body.append(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(link.href);
}

/** Asks for a file; resolves its text, or null when none is chosen. */
export function PickJsonText(file)
{
    return new Promise((resolve) =>
    {
        const input = document.createElement(file.inputTag);
        input.type = file.inputType;
        input.accept = file.accept;
        input.addEventListener(DomEvent.Change, () =>
        {
            const chosen = input.files?.[0];
            resolve(chosen
                ? chosen.text()
                : null);
        });
        input.click();
    });
}
