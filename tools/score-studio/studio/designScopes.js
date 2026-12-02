import config from './designComponents.json' with { type: 'json' };

let current = 'card';
let change = null;

export function ActiveDesignScope()
{
    return current;
}

export function BindDesignScope(handler)
{
    change = handler;
}

export function SelectDesignScope(scope)
{
    if (!Object.hasOwn(config.tabs, scope))
    {
        return;
    }
    current = scope;
    change?.(scope);
}
