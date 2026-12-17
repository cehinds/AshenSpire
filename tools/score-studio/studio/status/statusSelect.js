// The select kind of status item: a dropdown of steps (the item's options.steps). It shows the
// value its reader returns; a reading between steps is added as one more option. Choosing a step
// calls the reader's Choose with the number.
import table from './statusBar.json' with { type: 'json' };

const settings = table.select;
const STEP_PATTERN = new RegExp(settings.numberPattern);

function numberIn(value)
{
    const found = STEP_PATTERN.exec(value);
    return found
        ? Number(found[0])
        : null;
}

export class SelectItemView
{
    constructor(context, item, element, read)
    {
        this.context = context;
        this.item = item;
        this.element = element;
        const steps = item.options?.steps ?? [];
        steps.forEach((step) => element.append(this.#option(step)));
        element.title = context.text(item.titleKey);
        element.setAttribute(table.ariaAttribute, context.text(item.titleKey));
        element.addEventListener(settings.changeEvent, () =>
        {
            read?.Choose?.(Number(element.value));
        });
    }

    /** Selects the option for the reading, adding a one-off option when it is no step. */
    Paint(value)
    {
        const step = numberIn(value);
        this.element.querySelector(`[${settings.customValueAttribute}]`)?.remove();
        if (step === null)
        {
            return;
        }
        const isStep = [...this.element.options].some((option) => Number(option.value) === step);
        if (!isStep)
        {
            const added = this.#option(step);
            added.setAttribute(settings.customValueAttribute, '');
            this.element.append(added);
        }
        this.element.value = String(step);
    }

    #option(step)
    {
        const option = this.context.document.createElement(settings.optionTag);
        option.value = String(step);
        option.textContent = this.context.text(this.item.labelKey, { value: step });
        return option;
    }
}
