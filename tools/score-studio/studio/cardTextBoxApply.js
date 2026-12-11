// Reads the text layout settings out of the drafted files and hands them to the card faces.
// It names no screen, so a project load, a live edit and a test all use it.
import config from './cardTextBoxSync.json' with { type: 'json' };

function valueIn(texts, path)
{
    const text = texts.get(config.file);
    if (!text)
    {
        return undefined;
    }
    try
    {
        return path.reduce((node, key) => node?.[key], JSON.parse(text));
    }
    catch
    {
        return undefined;
    }
}

/**
 * Applies the text box and the text rules found in the drafted file texts.
 * @param {Map<string, string>} texts The drafted file texts by path.
 * @param {{setTextBox: Function, setTextRules: Function}} setters What the faces read from.
 * @returns {boolean} True when the file was drafted and applied.
 */
export function ApplyCardTextBox(texts, setters)
{
    const textBox = valueIn(texts, config.path);
    if (!textBox)
    {
        return false;
    }
    setters.setTextBox(textBox);
    setters.setTextRules(valueIn(texts, config.rulesPath));
    return true;
}
