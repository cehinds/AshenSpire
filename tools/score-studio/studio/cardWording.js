import config from './cardWording.json' with { type: 'json' };
import { studioRegistries } from './studioCore.js';
import { MissingFaceWording } from '../../../src/model/cardFaceWording.js';

function field(tag, label)
{
    const wrapper = document.createElement('label');
    wrapper.textContent = label;
    const control = document.createElement(tag);
    wrapper.append(control);
    return { wrapper, control };
}

async function changeWording(mode, text)
{
    const { MutateSelectedCard } = await import('./cardEdit.js');
    MutateSelectedCard(card =>
    {
        card.faceWording = { ...card.faceWording, mode };
        if (text !== undefined)
        {
            card.faceWording.text = text;
        }
    }, { autoName: false, autoText: false });
}

export function RenderCardWording(def, anchor)
{
    if (!anchor?.parentElement)
    {
        return;
    }
    let host = anchor.parentElement.querySelector(`.${config.hostClass}`);
    if (!host)
    {
        host = document.createElement('div');
        host.className = config.hostClass;
        anchor.insertAdjacentElement('afterend', host);
    }
    if (host.contains(document.activeElement) && document.activeElement.tagName === 'TEXTAREA')
    {
        return;
    }
    const mode = field('select', config.label);
    mode.control.title = config.hint;
    for (const option of config.options)
    {
        const element = document.createElement('option');
        element.value = option.value;
        element.textContent = option.label;
        mode.control.append(element);
    }
    mode.control.value = def.faceWording?.mode || 'auto';
    mode.control.addEventListener('change', () => changeWording(mode.control.value));
    const text = field('textarea', config.customLabel);
    text.control.title = config.customHint;
    text.control.value = def.faceWording?.text || '';
    text.wrapper.hidden = mode.control.value !== 'custom';
    text.control.addEventListener('change', () =>
    {
        const proposed = { ...def, faceWording: { ...def.faceWording, mode: 'custom', text: text.control.value } };
        const missing = MissingFaceWording(proposed, studioRegistries);
        warning.textContent = missing.length ? config.warning + missing.join(', ') : '';
        changeWording('custom', text.control.value);
    });
    const warning = document.createElement('div');
    warning.setAttribute('role', 'status');
    const missing = MissingFaceWording(def, studioRegistries);
    warning.textContent = missing.length ? config.warning + missing.join(', ') : '';
    host.replaceChildren(mode.wrapper, text.wrapper, warning);
}
