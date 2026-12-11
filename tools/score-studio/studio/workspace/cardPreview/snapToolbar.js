// The snap toolbar of the Card preview tab: a Snap switch, the grid size and a Show grid switch,
// all writing the one shared snap setting. The grid overlay follows those settings.
import {
    OnSnapChange,
    SetSnapSettings,
    SnapSettings,
} from '../../../engineAdapter.js';
import config from './snapToolbar.json' with { type: 'json' };
import uiConfig from '../../../contentEditor/contentEditorUi.json' with { type: 'json' };
import { BindNumberInput } from '../../../contentEditor/formKit/numberInput.js';

const { classes, words, attributes } = config;
let unsubscribe = null;

function labelled(text, hint, control)
{
    const label = document.createElement(config.labelTag);
    label.className = classes.label;
    label.setAttribute(attributes.title, hint);
    label.append(control, document.createTextNode(text));
    return label;
}

function checkbox(key, controls)
{
    const input = document.createElement(config.inputTag);
    input.type = config.types.checkbox;
    input.checked = SnapSettings()[key];
    controls.push(() =>
    {
        input.checked = SnapSettings()[key];
    });
    input.addEventListener(config.events.change, () => SetSnapSettings({ [key]: input.checked }));
    return input;
}

function gridInput(controls)
{
    const input = document.createElement(config.inputTag);
    controls.push(() =>
    {
        if (document.activeElement !== input)
        {
            input.value = SnapSettings()[config.keys.grid];
        }
    });
    input.className = classes.number;
    BindNumberInput(input, {
        settings: uiConfig.formKit.numberInput,
        value: SnapSettings()[config.keys.grid],
        step: config.step,
        onCommit: (text, number) => SetSnapSettings({ [config.keys.grid]: number }),
    });
    return input;
}

function paintGrid(host)
{
    host.querySelector(config.gridSelector)?.remove();
    const settings = SnapSettings();
    const face = host.querySelector(config.faceSelector);
    if (!settings.showGrid || !face)
    {
        return;
    }
    const size = face.getBoundingClientRect().width / config.cqwPerFace * settings[config.keys.grid];
    const grid = document.createElement(config.tag);
    grid.className = classes.grid;
    grid.style.backgroundImage = config.gridTemplate;
    grid.style.backgroundSize = config.sizeTemplate.replaceAll(config.sizeToken, size);
    host.append(grid);
}

/** Draws the grid over every preview card in the root, or removes it when it is off. */
export function PaintPreviewGrid(root)
{
    root.querySelectorAll(config.faceHostSelector).forEach(paintGrid);
}

/** The toolbar element; it repaints the grid in the root whenever a setting changes. */
export function SnapToolbar(root)
{
    unsubscribe?.();
    const controls = [];
    unsubscribe = OnSnapChange(() =>
    {
        controls.forEach((refresh) => refresh());
        PaintPreviewGrid(root);
    });
    const bar = document.createElement(config.tag);
    bar.className = classes.toolbar;
    bar.append(
        labelled(words.snap, words.snapHint, checkbox(config.keys.enabled, controls)),
        labelled(words.grid, words.gridHint, gridInput(controls)),
        labelled(words.showGrid, words.showGridHint, checkbox(config.keys.showGrid, controls)),
    );
    return bar;
}
