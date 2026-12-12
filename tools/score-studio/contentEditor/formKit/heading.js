// `heading`: a group title between rows of a form, such as Typography in the part panel.
import { DomTag } from '../../studio/kit/dom.js';
import { El } from '../dom.js';
import { FieldRenderer } from '../fieldRenderer.js';
import words from './heading.json' with { type: 'json' };

export class HeadingRenderer extends FieldRenderer
{
    Control()
    {
        return El(DomTag.Span, { className: words.className });
    }
}
