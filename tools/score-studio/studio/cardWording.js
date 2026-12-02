import config from './cardWording.json' with { type: 'json' };
import { studioRegistries } from './studioCore.js';
import { MissingFaceWording } from '../../../src/model/cardFaceWording.js';

function field(tag, label)
{
    const wrapper = document.createElement(config.tokens.label);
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

function wordingHost(anchor)
{
    let host = anchor.parentElement.querySelector(config.hostSelector);
    if (!host)
    {
        host = document.createElement(config.tokens.div);
        host.className = config.hostClass;
        anchor.insertAdjacentElement(config.tokens.afterend, host);
    }
    return host;
}

function wordingMode(def)
{
    const mode = field(config.tokens.select, config.label);
    mode.control.title = config.hint;
    for (const option of config.options)
    {
        const element = document.createElement(config.tokens.option);
        element.value = option.value;
        element.textContent = option.label;
        mode.control.append(element);
    }
    mode.control.value = def.faceWording?.mode || config.tokens.auto;
    mode.control.addEventListener(config.tokens.change, () => changeWording(mode.control.value));
    return mode;
}

function warningText(def)
{
    const missing = MissingFaceWording(def, studioRegistries);
    return missing.length ? config.warning + missing.join(config.tokens.separator) : '';
}

function customWording(def, mode, warning)
{
    const text = field(config.tokens.textarea, config.customLabel);
    text.control.title = config.customHint;
    text.control.value = def.faceWording?.text || '';
    text.wrapper.hidden = mode.control.value !== config.tokens.custom;
    text.control.addEventListener(config.tokens.change, () =>
    {
        const faceWording = {
            ...def.faceWording,
            mode: config.tokens.custom,
            text: text.control.value,
        };
        warning.textContent = warningText({ ...def, faceWording });
        changeWording(config.tokens.custom, text.control.value);
    });
    return text;
}

export function RenderCardWording(def, anchor)
{
    if (!anchor?.parentElement)
    {
        return;
    }
    const host = wordingHost(anchor);
    if (host.contains(document.activeElement)
        && document.activeElement.tagName === config.tokens.TEXTAREA)
    {
        return;
    }
    const mode = wordingMode(def);
    const warning = document.createElement(config.tokens.div);
    warning.setAttribute(config.tokens.role, config.tokens.status);
    warning.textContent = warningText(def);
    const text = customWording(def, mode, warning);
    host.replaceChildren(mode.wrapper, text.wrapper, warning);
}
