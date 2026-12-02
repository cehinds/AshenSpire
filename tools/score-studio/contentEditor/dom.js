export function CreateElement(
    tag,
    options = {},
    children = [],
)
{
    const element = document.createElement(tag);
    if (options.className)
    {
        element.className = options.className;
    }
    if (options.text !== undefined)
    {
        element.textContent = options.text;
    }
    if (options.title)
    {
        element.title = options.title;
    }
    for (const [name, value] of Object.entries(options.attributes || {}))
    {
        element.setAttribute(name, value);
    }
    for (const [eventName, handler] of Object.entries(options.on || {}))
    {
        element.addEventListener(eventName, handler);
    }
    element.append(...children.filter(Boolean));
    return element;
}

export const El = CreateElement;

export function Button(
    text,
    className,
    onClick,
    title = '',
)
{
    const attributes = {
        type: 'button',
    };
    return CreateElement('button', {
        className,
        text,
        title,
        attributes,
        on: {
            click: onClick,
        },
    });
}

export function TextInput(
    value,
    onText,
    {
        className = '',
        type = 'text',
        list = '',
    } = {},
)
{
    const input = CreateElement('input', {
        className,
        attributes: {
            type,
            spellcheck: 'false',
        },
        on: {
            input: () => onText(input.value),
        },
    });
    if (list)
    {
        input.setAttribute('list', list);
    }
    input.value = value;
    return input;
}

export function Option(text, value)
{
    return CreateElement('option', {
        text,
        attributes: {
            value,
        },
    });
}

export function DataList(id, options)
{
    const children = options.map((option) =>
        CreateElement('option', { attributes: { value: option } }),
    );
    return CreateElement(
        'datalist',
        { attributes: { id } },
        children,
    );
}
