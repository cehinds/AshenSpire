// The state that belongs to one fight. A module asks for its part with SessionState(name, create)
// and reads and writes it like a plain object; a new fight starts a fresh session, so nothing
// carries over from the last one. A rewind rebuilds the same fight and keeps its session.
const sessions = {
    current: new Map(),
};

function partOf(name, create)
{
    if (!sessions.current.has(name))
    {
        sessions.current.set(name, create());
    }
    return sessions.current.get(name);
}

/** The fight's part `name` as an object; `create()` makes it fresh for each fight. */
export function SessionState(name, create)
{
    const part = () => partOf(name, create);
    return new Proxy({}, {
        get: (target, key) => part()[key],
        set: (target, key, value) =>
        {
            part()[key] = value;
            return true;
        },
        has: (target, key) => key in part(),
        ownKeys: () => Reflect.ownKeys(part()),
        getOwnPropertyDescriptor: (target, key) =>
        {
            const descriptor = Reflect.getOwnPropertyDescriptor(part(), key);
            return descriptor && {
                ...descriptor,
                configurable: true,
            };
        },
    });
}

/** Starts a fresh session: every part is made again the next time it is read. */
export function StartFightSession()
{
    sessions.current = new Map();
}
