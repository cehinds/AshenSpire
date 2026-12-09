// The form head lines of a templated entry: which template it extends and any template problem.
import { FillTemplate } from '../../../src/model/textTemplate.js';
import { El } from './dom.js';
import { DomTag } from '../studio/kit/dom.js';

// Nothing for an entry that extends no template, so untemplated forms look as before.
export function TemplateHeadLines(entry, ui)
{
    const templates = entry.templates;
    const entryValue = entry.Read();
    const templateId = templates?.TemplateOf(entryValue);
    if (templateId === undefined)
    {
        return [];
    }
    const noteText = FillTemplate(ui.text.templates.fromTemplate, { template: templateId });
    const note = El(DomTag.Span, { className: ui.classes.templateNote, text: noteText });
    const problems = templates.Problems(entryValue, entry.key).map((message) =>
    {
        return El(DomTag.Div, { className: ui.classes.templateProblem, text: message });
    });
    return [
        note,
        ...problems,
    ];
}
