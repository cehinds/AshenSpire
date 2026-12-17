// Double-click a pane head to fold or unfold the section under it; the choice is remembered.
import config from './sectionFold.json' with { type: 'json' };
import {
    ReadStoredJson,
    WriteStoredJson,
} from '../studioEnv.js';
import { StorageKey } from './storage.js';
import {
    FoldGlyph,
    ToggledFold,
} from './sectionFoldModel.js';
import {
    DomEvent,
    DomTag,
} from './dom.js';

const CLASSES = config.classes;

/** The fold names of the Attributes tab's sections. */
export const SectionFoldIds = Object.freeze({ ...config.sections });

function readFolds()
{
    return ReadStoredJson(StorageKey(config.storageKey), {});
}

function applyFold(head, glyph, isFolded)
{
    head.classList.toggle(CLASSES.folded, isFolded);
    glyph.textContent = FoldGlyph(isFolded);
}

function buildGlyph(head)
{
    const glyph = head.ownerDocument.createElement(DomTag.Span);
    glyph.className = CLASSES.glyph;
    head.querySelector(config.headingSelector)?.prepend(glyph);
    return glyph;
}

/** Folds or unfolds the section under `host` directly, as a double-click on its head does. */
export function SetSectionFold(host, id, isFolded)
{
    const head = host?.querySelector(config.headSelector);
    const glyph = head?.querySelector(config.glyphSelector);
    if (!head || !glyph)
    {
        return;
    }
    WriteStoredJson(StorageKey(config.storageKey), {
        ...readFolds(),
        [id]: isFolded,
    });
    applyFold(head, glyph, isFolded);
}

/** Marks the first pane head under `host` foldable; section is a key of config.sections. */
export function BindSectionFold(host, id)
{
    const head = host?.querySelector(config.headSelector);
    if (!head)
    {
        return;
    }
    const glyph = buildGlyph(head);
    applyFold(head, glyph, Boolean(readFolds()[id]));
    head.addEventListener(DomEvent.DoubleClick, (event) =>
    {
        if (event.target.closest(config.interactiveSelector))
        {
            return;
        }
        const next = ToggledFold(readFolds(), id);
        WriteStoredJson(StorageKey(config.storageKey), next);
        applyFold(head, glyph, next[id]);
    });
}
