// A document owns JSON values. Callers receive copies and commit one complete
// transaction at a time, including multi-object commands and their inverses.
import settings from '../../config/studioSettings.json' with { type: 'json' };
import config from './systems.json' with { type: 'json' };
import { HistoryPolicy } from './preferences.js';

function boundedPush(list, value, limit)
{
    list.push(value);
    if (list.length > limit)
    {
        list.shift();
    }
}

export class DraftDocument
{
    #current;
    #base;
    #past = [];
    #future = [];
    #revision = 0;
    #limit;
    #clearOnSave;
    #validate;

    constructor(initial, options = {})
    {
        const {
            limit = settings.history.undoDepth,
            validate = () => [],
            undoPolicy,
        } = options;
        if (!Number.isSafeInteger(limit) || limit < 1)
        {
            throw new Error(config.words.limit);
        }
        const policy = HistoryPolicy(limit, undoPolicy);
        this.#limit = policy.limit;
        this.#clearOnSave = policy.clearOnSave;
        this.#validate = validate;
        this.#current = structuredClone(initial);
        this.#base = JSON.stringify(initial);
    }

    get revision() { return this.#revision; }
    get dirty() { return JSON.stringify(this.#current) !== this.#base; }
    get canUndo() { return this.#past.length > 0; }
    get canRedo() { return this.#future.length > 0; }

    read()
    {
        return structuredClone(this.#current);
    }

    #check(expected)
    {
        if (expected !== this.#revision)
        {
            throw new Error(config.words.stale);
        }
    }

    // Commands are synchronous reducers. A failed reducer or validation leaves
    // both history stacks unchanged. Async callers supply their source revision.
    execute(commands, expected = this.#revision)
    {
        this.#check(expected);
        const next = commands.reduce((draft, command) => command(draft), this.read());
        return this.replace(next, expected);
    }

    replace(next, expected = this.#revision)
    {
        this.#check(expected);
        const copy = structuredClone(next);
        const errors = this.#validate(copy);
        if (errors.length)
        {
            throw new Error(errors.join(config.line));
        }
        if (JSON.stringify(copy) === JSON.stringify(this.#current))
        {
            return false;
        }
        boundedPush(this.#past, this.#current, this.#limit);
        this.#future.length = 0;
        this.#current = copy;
        this.#revision++;
        return true;
    }

    #move(from, to)
    {
        if (!from.length)
        {
            return false;
        }
        boundedPush(to, this.#current, this.#limit);
        this.#current = from.pop();
        this.#revision++;
        return true;
    }

    undo() { return this.#move(this.#past, this.#future); }
    redo() { return this.#move(this.#future, this.#past); }

    markSaved(expected)
    {
        this.#check(expected);
        this.#base = JSON.stringify(this.#current);
        if (this.#clearOnSave)
        {
            this.#past.length = 0;
            this.#future.length = 0;
        }
    }

    revert()
    {
        return this.replace(JSON.parse(this.#base));
    }
}
