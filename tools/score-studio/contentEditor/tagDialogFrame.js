// The tag dialog's three regions (header, body, footer, split by one line each) and the split
// Save button whose caret opens more ways to save. Classes and words come from customTags.json.
import names from './domNames.json' with { type: 'json' };
import { BindMenu } from '../studio/workspace/kit/menu.js';
import { Button, El } from './dom.js';
import { DomTag } from '../studio/kit/dom.js';

/** The header, the scrolling body and the footer, as three nodes for the dialog. */
export function TagDialogFrame({
    classes,
    headNodes,
    bodyNodes,
    footNodes,
})
{
    return [
        El(DomTag.Div, { className: classes.dialogHead }, headNodes),
        El(DomTag.Div, { className: classes.dialogBody }, bodyNodes),
        El(DomTag.Div, { className: classes.dialogFoot }, footNodes),
    ];
}

/** The main button and a caret button that opens `entries` (a menu) under it. */
export function SplitButton({
    main,
    caretGlyph,
    caretTip,
    entries,
    classes,
})
{
    const caret = Button(caretGlyph, classes.splitCaret, null, caretTip);
    caret.setAttribute(names.ariaLabel, caretTip);
    BindMenu(caret, entries);
    return El(DomTag.Span, { className: classes.split }, [main, caret]);
}
