// The Gallery's Reload button. Between loads the Gallery asks for nothing; this is how the owner
// asks again: missing pictures are forgotten, the Gallery is drawn again, and the button counts
// the pictures still loading.
import reloadConfig from './galleryReload.json' with { type: 'json' };
import { StudioText } from '../studioText.js';
import { DomAttr, DomEvent, DomTag, InputType } from './kit/dom.js';
import { ForgetMissingImages } from './imageGate.js';
import { CancelContentLoads } from '../contentEditor/contentApi.js';
import { RevalidateStudioCache } from '../swClient.js';

const NO_COUNT = 0;
const words = reloadConfig.text;
let current = new AbortController();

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

function waitForSettled(pane, onProgress, signal)
{
    const deadline = Date.now() + reloadConfig.maxWaitSeconds * reloadConfig.millisecondsPerSecond;
    return new Promise((resolve) =>
    {
        const check = () =>
        {
            const pending = pendingImages(pane).length;
            onProgress(pending);
            if (pending === NO_COUNT || Date.now() > deadline || signal.aborted)
            {
                resolve();
                return;
            }
            setTimeout(check, reloadConfig.pollSeconds * reloadConfig.millisecondsPerSecond);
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
            ? reloadConfig.ariaTrue
            : reloadConfig.ariaFalse,
    );
}

/** A Reload button for one gallery; `redraw` draws that gallery again. */
export function BuildReloadButton(redraw, paneOf)
{
    const button = document.createElement(DomTag.Button);
    button.classList.add(...reloadConfig.button);
    button.type = InputType.button;
    button.title = StudioText(words.tip);
    button.setAttribute(DomAttr.ariaLabel, StudioText(words.tip));
    paintProgress(button, NO_COUNT);
    button.addEventListener(DomEvent.Click, async () =>
    {
        current.abort();
        CancelContentLoads();
        setBusy(button, true);
        ForgetMissingImages();
        RevalidateStudioCache();
        redraw();
        current = new AbortController();
        const { signal } = current;
        const pane = paneOf();
        if (pane)
        {
            askAgain(pane);
            await waitForSettled(pane, (pending) => paintProgress(button, pending), signal);
        }
        if (signal.aborted)
        {
            return;
        }
        paintProgress(button, NO_COUNT);
        setBusy(button, false);
    });
    return button;
}

/** Stops waiting on a Gallery load that a filter or view change made stale. */
export function CancelGalleryLoad()
{
    current.abort();
    current = new AbortController();
}
