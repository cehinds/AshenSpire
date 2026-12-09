// Expanded Design Studio modal wrapper: mounts the unified Design Studio surface
// (per-card art, components, global overlays, and card icons) in an expanded overlay
// with Cancel/Restore, Maximize, and one-click "Open in Design tab".
import artStudio from '../config/artStudio.json' with { type: 'json' };
import designCfg from '../config/designStudio.json' with { type: 'json' };
import inspector from '../config/inspector.json' with { type: 'json' };
import kit from '../config/kit.json' with { type: 'json' };
import { StudioText } from '../../../studioText.js';
import { state as studioState } from '../../studioState.js';
import {
    DomEvent,
    DomTag,
    InputType,
} from '../../kit/dom.js';
import { El } from '../kit/el.js';
import { KitFrame } from '../kit/kitHost.js';
import { CloseMenu } from '../kit/menu.js';
import { MountDesignStudio, OpenDesignStudio } from './designStudioSurface.js';
import { ToastWithUndo } from './inspectorUi.js';
import { StudioEdits } from './studioEdits.js';

const { studioSections } = inspector;
const { art } = studioSections;
const { modal: artModal } = art;
const { classes, glyphs, textKeys: Keys } = artStudio;

let activeBackdrop = null;
let activeMount = null;

function liveCardOf(cardId, fallback)
{
    return studioState.cards.find((entry) => entry.id === cardId) ?? fallback;
}

function makeButton(className, label)
{
    const btn = El(DomTag.Button, className, label);
    btn.type = InputType.button;
    return btn;
}

/** Closes the expanded Design Studio modal if it is currently open. */
export function CloseArtCustomizeModal()
{
    activeMount?.destroy?.();
    activeMount = null;
    activeBackdrop?.remove();
    activeBackdrop = null;
}

/** Opens the expanded unified Design Studio modal for a card, optionally focusing one layer. */
export function OpenArtCustomizeModal(card, initialLayerId = null)
{
    CloseMenu();
    CloseArtCustomizeModal();

    const frame = KitFrame();
    if (!frame)
    {
        return;
    }

    const initialArtSnapshot = card?.art === undefined
        ? undefined
        : structuredClone(card.art);
    const initialArtKey = JSON.stringify(initialArtSnapshot);

    const backdrop = El(DomTag.Div, artModal.backdropClass);
    const box = El(DomTag.Div, artModal.boxClass);
    box.setAttribute(kit.modal.roleAttribute, kit.modal.role);

    const contentHost = El(DomTag.Div, designCfg.classes.modalHost);
    const footer = El(DomTag.Div, artModal.footerClass);
    const footerHint = El(DomTag.Span, classes.footerHint, StudioText(Keys.footerHint));
    const footerActions = El(DomTag.Div, classes.footerActions);
    const cancelBtn = makeButton(kit.modal.classes.button, StudioText(Keys.cancel));
    const doneBtn = makeButton(kit.modal.classes.primary, StudioText(Keys.done));
    footerActions.append(cancelBtn, doneBtn);
    footer.append(footerHint, footerActions);

    box.append(contentHost, footer);
    backdrop.append(box);
    frame.append(backdrop);
    activeBackdrop = backdrop;

    function close()
    {
        CloseArtCustomizeModal();
    }

    function cancelAndClose()
    {
        if (card)
        {
            const latest = liveCardOf(card.id, card);
            if (JSON.stringify(latest?.art) !== initialArtKey)
            {
                StudioEdits.artRestore(card.id, initialArtSnapshot);
                ToastWithUndo(StudioText(Keys.cancelDone));
            }
        }
        close();
    }

    activeMount = MountDesignStudio(contentHost, {
        mode: designCfg.modes.modal,
        initialCardId: card?.id || null,
        initialLayerId,
        onClose: close,
        onDockToTab: () =>
        {
            close();
            OpenDesignStudio({ layerId: initialLayerId });
        },
        onToggleMaximize: (maxBtn) =>
        {
            const maxed = box.classList.toggle(classes.modalMaximized);
            maxBtn.textContent = maxed
                ? glyphs.restore
                : glyphs.maximize;
        },
    });

    cancelBtn.addEventListener(DomEvent.Click, cancelAndClose);
    doneBtn.addEventListener(DomEvent.Click, close);
    backdrop.addEventListener(DomEvent.Click, (event) =>
    {
        if (event.target === backdrop)
        {
            close();
        }
    });
}
