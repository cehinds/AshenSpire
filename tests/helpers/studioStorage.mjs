// Stand-ins Studio's modules need when node imports them: browser storage and recorded markup.
export function MemoryStorage()
{
    const store = new Map();
    return {
        getItem: key => store.get(key) ?? null,
        setItem: (key, value) => store.set(key, String(value)),
        removeItem: key => store.delete(key),
    };
}

// The fake DOM keeps no markup text, so each element's assigned innerHTML is recorded and read back.
export function WithRecordedMarkup(dom, run)
{
    const prototype = Object.getPrototypeOf(dom.document.body);
    const descriptor = Object.getOwnPropertyDescriptor(prototype, 'innerHTML');
    const markup = new WeakMap();
    Object.defineProperty(prototype, 'innerHTML', {
        configurable: true,
        get()
        {
            return markup.get(this) ?? '';
        },
        set(value)
        {
            markup.set(this, value);
            descriptor.set.call(this, value);
        },
    });
    try
    {
        return run();
    }
    finally
    {
        delete prototype.innerHTML;
        Object.defineProperty(prototype, 'innerHTML', descriptor);
    }
}
