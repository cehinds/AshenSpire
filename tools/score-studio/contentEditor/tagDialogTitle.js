// The tag dialog's title: the Name as it is typed (or a fallback), a mark while changes are
// unsaved, and a short green note after a save. Words, classes and the delay come from config.
import { El } from './dom.js';
import { DomTag } from '../studio/kit/dom.js';

/** `fallback` shows while the name is empty; `settings` is the title block of customTags.json. */
export function TagTitle({ fallback, settings })
{
    const { classes, words } = settings;
    const text = El(DomTag.Span, { className: classes.titleText });
    const mark = El(DomTag.Span, {
        className: classes.titleDirty,
        text: words.dirtyMark,
        title: words.dirtyTip,
    });
    const saved = El(DomTag.Span, {
        className: classes.titleSaved,
        text: words.savedNote,
    });
    const node = El(DomTag.Heading3, { className: classes.titleRow }, [text, mark, saved]);
    let timer = null;
    const SetName = (name) =>
    {
        const shown = String(name ?? '').trim() || fallback;
        if (text.textContent === shown)
        {
            return;
        }
        text.textContent = shown;
        text.title = shown;
    };
    const SetDirty = (isDirty) =>
    {
        mark.hidden = !isDirty;
    };
    const FlashSaved = () =>
    {
        saved.hidden = false;
        clearTimeout(timer);
        timer = setTimeout(() =>
        {
            saved.hidden = true;
        }, settings.savedMs);
    };
    SetDirty(false);
    saved.hidden = true;
    SetName('');
    return {
        node,
        SetName,
        SetDirty,
        FlashSaved,
    };
}
