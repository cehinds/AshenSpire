const providers = new Map();
const listeners = new Set();

/** A provider returns its current labelled actions, or null while its component is inactive. */
export function RegisterComponentActions(id, provider)
{
    providers.set(id, provider);
    return () =>
    {
        if (providers.get(id) === provider)
        {
            providers.delete(id);
        }
    };
}

export function CurrentComponentActions()
{
    for (const provider of [...providers.values()].reverse())
    {
        const current = provider();
        if (current)
        {
            return current;
        }
    }
    return null;
}

export function RefreshComponentActions()
{
    for (const listener of listeners)
    {
        listener(CurrentComponentActions());
    }
}

export function OnComponentActionsChange(listener)
{
    listeners.add(listener);
    return () => listeners.delete(listener);
}

export function RunComponentAction(action)
{
    const command = CurrentComponentActions()?.[action];
    if (!command?.enabled || !command.run)
    {
        return false;
    }
    return command.run();
}
