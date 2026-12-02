import ui from './designCanvas.json' with { type: 'json' };
import { LayerSelection, ToggleLayer, PinLayer, IsLayerLocked } from './designLayerState.js';

export function LayerStackSelection(row, card, id, order, mutate, redraw)
{
    const selection = LayerSelection(card);
    const position = document.createElement(ui.tokens.span);
    position.className = ui.classes.position;
    position.textContent = String(order.indexOf(id));
    row.prepend(position);
    const choose = document.createElement(ui.tokens.input);
    choose.type = ui.tokens.checkbox;
    choose.className = ui.classes.selection;
    choose.checked = selection.ids.includes(id);
    choose.setAttribute(ui.tokens.ariaLabel, ui.select);
    choose.addEventListener(ui.tokens.change, () =>
    {
        ToggleLayer(card, id, choose.checked);
        redraw();
    });
    const lock = document.createElement(ui.tokens.button);
    lock.type = ui.tokens.button;
    lock.className = ui.classes.lock + ui.tokens.space + ui.classes.button;
    const locked = IsLayerLocked(card.art?.layers, id);
    lock.textContent = locked ? ui.glyphs.locked : ui.glyphs.unlocked;
    lock.title = locked ? ui.unlock : ui.lock;
    lock.setAttribute(ui.tokens.ariaLabel, lock.title);
    lock.setAttribute(ui.tokens.ariaPressed, String(locked));
    lock.addEventListener(ui.tokens.click, () => mutate(layers => PinLayer(layers, order, id)));
    row.append(lock, choose);
    row.classList.toggle(ui.classes.selected, choose.checked);
}

export function LayerStackToolbar(card, ids, move, redraw, remove)
{
    const host = document.createElement(ui.tokens.div);
    host.className = ui.classes.toolbar;
    for (const [label, action, glyph] of [
        [ui.all, () =>
        {
            const selection = LayerSelection(card);
            selection.ids = ids.filter(id => !IsLayerLocked(card.art?.layers, id));
            selection.active = selection.ids[0];
            redraw();
        }],
        [ui.remove, remove],
        [ui.up, () => move(LayerSelection(card).active, -1), ui.glyphs.up],
        [ui.down, () => move(LayerSelection(card).active, 1), ui.glyphs.down],
    ])
    {
        const control = document.createElement(ui.tokens.button);
        control.type = ui.tokens.button;
        control.className = ui.classes.button;
        control.textContent = glyph || label;
        control.title = label;
        control.setAttribute(ui.tokens.ariaLabel, label);
        control.addEventListener(ui.tokens.click, action);
        host.append(control);
    }
    return host;
}
