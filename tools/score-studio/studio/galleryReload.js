// The Gallery's Reload button. Between loads the Gallery asks for nothing; this is how the owner
// asks again: missing pictures are forgotten, the Gallery is drawn again, and the button counts
// the pictures still loading.
import reloadConfig from './galleryReload.json' with { type: 'json' };
import { StudioText } from '../studioText.js';
import { DomAttr, DomEvent, DomTag, InputType } from './kit/dom.js';
import { ClearMissingImages } from './imageGate.js';

const MILLISECONDS = 1000;
const NO_COUNT = 0;
const TRUE_TEXT = 'true';
const FALSE_TEXT = 'false';
const words = reloadConfig.text;

function pendingImages(pane)
{
    return [...pane.querySelectorAll(reloadConfig.imageSelector)].filter((image) => !image.complete);
}

function askAgain(pane)
{
    pane.querySelectorAll(reloadConfig.imageSelector).forEach((image) =>
    {
        image.src = image.src;
    });
}

function waitForSettled(pane, onProgress)
{
    const deadline = Date.now() + reloadConfig.maxWaitSeconds * MILLISECONDS;
    return new Promise((resolve) =>
    {
        const check = () =>
        {
            const pending = pendingImages(pane).length;
            onProgress(pending);
            if (pending === NO_COUNT || Date.now() > deadline)
            {
                resolve();
                return;
            }
            setTimeout(check, reloadConfig.pollSeconds * MILLISECONDS);
        };
        check();
    });
}

function paintProgress(button, pending)
{
    button.textContent = pending === NO_COUNT
        ? StudioText(words.label)
        : StudioText(words.progress, { count: pending });
}

function setBusy(button, busy)
{
    button.disabled = busy;
    button.classList.toggle(reloadConfig.loadingClass, busy);
    button.setAttribute(
        reloadConfig.ariaBusy,
        busy
            ? TRUE_TEXT
            : FALSE_TEXT,
    );
}

/** A Reload button for one gallery; `redraw` draws that gallery again. */
export function BuildReloadButton(redraw, paneOf)
{
    const button = document.createElement(DomTag.Button);
    button.classList.add(...reloadConfig.button.split(' '));
    button.type = InputType.button;
    button.title = StudioText(words.tip);
    button.setAttribute(DomAttr.ariaLabel, StudioText(words.tip));
    paintProgress(button, NO_COUNT);
    button.addEventListener(DomEvent.Click, async () =>
    {
        setBusy(button, true);
        ClearMissingImages();
        redraw();
        const pane = paneOf();
        if (pane)
        {
            askAgain(pane);
            await waitForSettled(pane, (pending) => paintProgress(button, pending));
        }
        paintProgress(button, NO_COUNT);
        setBusy(button, false);
    });
    return button;
}
