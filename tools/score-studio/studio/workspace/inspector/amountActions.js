import { DomAttr, DomEvent, DomTag } from '../../kit/dom.js';
import { El } from '../kit/el.js';
import { AnchorMenu, BindMenu, ShowMenu } from '../kit/menu.js';
import { FeatureEdits } from './featureEdits.js';
import { ToastWithUndo } from './inspectorUi.js';
import { EffectPlace, SetTriggerEffectField } from './triggersEdits.js';
import config from './inspectorDesigner.json' with { type: 'json' };
import inspector from '../config/inspector.json' with { type: 'json' };
import { SupportsFormula } from './amountModel.js';
import { AmountEditor } from './amountEditor.js';

const { words, types, classes } = config;
const { amountField } = inspector.effects;

function actions(line, source)
{
    const fixed = Number.isFinite(source.effect.amount);
    const button = El(DomTag.Button, classes.amountToggle, source.trigger
        ? words.options
        : fixed ? config.symbol : source.effect.amount.f);
    button.title = [source.title, words.formulaTip].join(config.separator);
    button.setAttribute(DomAttr.ariaLabel, [words.amountAction, source.title].join(config.space));
    let panel;
    function close()
    {
        panel?.remove();
        panel = null;
        button.focus();
    }
    function open(mode)
    {
        panel?.remove();
        panel = AmountEditor(source, mode, close);
        line.after(panel);
        panel.querySelector(config.selectors.input)?.focus();
    }
    function entries()
    {
        const options = [
            { label: fixed ? words.formula : words.editFormula, run: () => open(types.formula) },
            { label: words.bind, run: () => open(types.bind) },
        ];
        if (!fixed)
        {
            options.push({ label: words.fixed, run: () => open(types.fixed) });
        }
        options.push({ label: words.dependencies, run: () => open(types.inspect) });
        return options;
    }
    BindMenu(button, entries);
    line.addEventListener(DomEvent.ContextMenu, event =>
    {
        event.preventDefault();
        event.stopPropagation();
        ShowMenu(button, entries());
        AnchorMenu(button);
    });
    return button;
}

/** The effect amount is stored before face scaling. Its normal stepper still edits face values. */
export function CardAmountButton(line, card, row)
{
    const read = () => card.effects?.[row.index];
    const source = {
        read,
        effect: read(),
        title: [words.effect, row.name, row.index + 1].join(config.separator),
        write(value)
        {
            FeatureEdits.setField(card.id, row.index, amountField, value);
            ToastWithUndo(words.amountChanged);
        },
    };
    return SupportsFormula(source, row.count) ? actions(line, source) : null;
}

/** Works in the main card, tag and Rule Lab editors, including composed child effects. */
export function TriggerAmountButton(line, binding, row, part)
{
    const read = () =>
    {
        const trigger = binding.record?.triggers?.[row.index];
        if (!trigger)
        {
            return null;
        }
        const { list, position } = EffectPlace(trigger, part.doIndex);
        return list?.[position];
    };
    const source = {
        trigger: true,
        read,
        effect: read(),
        title: [words.trigger, row.index + 1, part.name, part.doIndex].join(config.separator),
        write(value)
        {
            binding.edit(def =>
                SetTriggerEffectField(def, row.index, part.doIndex, amountField, value));
            binding.announce(words.amountChanged);
        },
    };
    return SupportsFormula(source, part.count) ? actions(line, source) : null;
}
