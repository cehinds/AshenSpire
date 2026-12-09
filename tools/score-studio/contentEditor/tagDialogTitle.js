// The tag dialog's title: the Name as it is typed (or a fallback), a mark while changes are
// unsaved, and a short green note after a save. Words, classes and the delay come from config.
import { El } from './dom.js';
import { SaveMarks } from './saveMarks.js';
import { DomTag } from '../studio/kit/dom.js';

/** `fallback` shows while the name is empty; `settings` is the title block of customTags.json. */
export function TagTitle({ fallback, settings })
{
    const { classes, words } = settings;
    const text = El(DomTag.Span, { className: classes.titleText });
    const marks = SaveMarks({
        classes: {
            dirty: classes.titleDirty,
            saved: classes.titleSaved,
            failed: classes.titleSaved,
        },
        words,
        savedMs: settings.savedMs,
    });
    const node = El(DomTag.Heading3, { className: classes.titleRow }, [text, ...marks.nodes]);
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
    SetName('');
    return {
        node,
        SetName,
        SetDirty: marks.SetDirty,
        FlashSaved: marks.FlashSaved,
    };
}
