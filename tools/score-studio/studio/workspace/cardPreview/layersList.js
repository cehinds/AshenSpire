// The Layers list of the Card preview tab: a compact tree of the parts on the shown face. It
// reads the part registry and the face itself, so a part added to the registry shows up here.
import {
    ApplyFaceSelection,
    FacePartById,
    OnFaceSelectionChange,
    PartsOnFace,
    SameFaceEntry,
    SelectedFaceParts,
} from '../../faceSelection.js';
import { SelectModes } from '../../selectionModes.js';
import config from './layersList.json' with { type: 'json' };

const { classes, words, attributes, tags } = config;

function rowText(entry)
{
    const label = FacePartById(entry.partId)?.label ?? entry.partId;
    return entry.markId
        ? [label, entry.markId].join(words.markJoiner)
        : label;
}

function modeFor(event)
{
    if (config.toggleKeys.some((key) => event[key]))
    {
        return SelectModes.remove;
    }
    return event[config.addKey]
        ? SelectModes.add
        : SelectModes.replace;
}

function isSelected(entry, selected)
{
    return selected.some((chosen) => SameFaceEntry(chosen, entry));
}

function row(item, selected)
{
    const node = document.createElement(tags.row);
    node.className = classes.row;
    node.setAttribute(attributes.type, attributes.button);
    node.style.setProperty(config.indentVar, item.depth);
    node.textContent = rowText(item.entry);
    const chosen = isSelected(item.entry, selected);
    node.classList.toggle(classes.selected, chosen);
    node.setAttribute(attributes.pressed, chosen ? attributes.yes : attributes.no);
    node.addEventListener(config.click, (event) =>
    {
        const mode = modeFor(event);
        const already = isSelected(item.entry, SelectedFaceParts());
        ApplyFaceSelection([item.entry], mode === SelectModes.remove && !already
            ? SelectModes.add
            : mode);
    });
    return node;
}

function fillList(list)
{
    const face = document.querySelector(config.faceSelector);
    const items = face
        ? PartsOnFace(face)
        : [];
    const selected = SelectedFaceParts();
    list.replaceChildren(...items.map((item) => row(item, selected)));
    if (!items.length)
    {
        list.textContent = words.empty;
    }
}

/** The Layers section for the Card preview tab; it keeps itself current while it is on the page. */
export function LayersList()
{
    const root = document.createElement(tags.root);
    root.className = classes.root;
    root.open = config.open;
    const title = document.createElement(tags.title);
    title.textContent = words.title;
    const list = document.createElement(tags.list);
    list.className = classes.list;
    root.append(title, list);
    let timer = null;
    const stops = [];
    const refresh = () =>
    {
        clearTimeout(timer);
        timer = setTimeout(() =>
        {
            if (!root.isConnected)
            {
                stops.forEach((stop) => stop());
                return;
            }
            fillList(list);
        }, config.refreshMs);
    };
    stops.push(OnFaceSelectionChange(refresh));
    window.addEventListener(config.syncEvent, refresh);
    stops.push(() => window.removeEventListener(config.syncEvent, refresh));
    refresh();
    return root;
}

// The Layers section lives at the top of the Game rules panel, so it sits with the part panel.
function mountIn(host)
{
    const editor = host.querySelector(config.hostEditor);
    const anchor = editor?.querySelector(config.hostAnchor);
    if (!anchor || editor.querySelector(`.${classes.root}`))
    {
        return;
    }
    anchor.before(LayersList());
}

/** Keeps the Layers section at the top of the Game rules panel while that panel is drawn. */
export function InstallLayersHost()
{
    const host = document.getElementById(config.hostId);
    if (!host)
    {
        const waiting = new MutationObserver(() =>
        {
            if (document.getElementById(config.hostId))
            {
                waiting.disconnect();
                InstallLayersHost();
            }
        });
        waiting.observe(document.body, {
            childList: true,
            subtree: true,
        });
        return;
    }
    new MutationObserver(() => mountIn(host)).observe(host, {
        childList: true,
        subtree: true,
    });
    mountIn(host);
}
