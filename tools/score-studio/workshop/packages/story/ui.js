import {
    DomEvent,
    DomTag,
    InputType,
} from '../../../studio/kit/dom.js';
import { El } from '../../dom.js';
import config from './story.json' with { type: 'json' };

export function Button(label, style, click)
{
    const button = El(DomTag.Button, style, label);
    button.type = InputType.button;
    button.addEventListener(DomEvent.Click, click);
    return button;
}

export function NumberText(index)
{
    return String(index + 1).padStart(config.digits, config.words.prefix);
}
