// Puts text on the clipboard for the Output pane: the browser's clipboard first, and the old
// select-and-copy way when the page may not use it (a frame without the permission).
import hosted from '../config/hosted.json' with { type: 'json' };

const { clipboard } = hosted.output;

function legacyCopy(text)
{
    const field = document.createElement(clipboard.fieldTag);
    field.value = text;
    field.setAttribute(clipboard.readOnlyAttribute, '');
    Object.entries(clipboard.fieldStyle).forEach(([name, value]) =>
    {
        field.style.setProperty(name, value);
    });
    document.body.append(field);
    field.select();
    const copied = document.execCommand(clipboard.command);
    field.remove();
    return copied;
}

/** Copies the text; resolves true when it reached the clipboard. */
export async function CopyToClipboard(text)
{
    try
    {
        await navigator.clipboard.writeText(text);
        return true;
    }
    catch
    {
        return legacyCopy(text);
    }
}
