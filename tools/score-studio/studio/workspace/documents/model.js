import navigation from './navigation.json' with { type: 'json' };
import config from './documents.json' with { type: 'json' };

function clamp(
    value,
    min,
    max,
    fallback,
)
{
    return Number.isFinite(value)
        ? Math.max(min, Math.min(max, value))
        : fallback;
}

/**
 * Restore only the published settings. Never read a draft from browser preferences.
 * @param {object} value Saved values.
 * @returns {object} Resolved settings or editor callbacks.
 */
export function Preferences(value = {})
{
    const { defaults, bounds } = config;
    return {
        density: Object.hasOwn(config.density, value?.density)
            ? value.density
            : defaults.density,
        scale: clamp(
            value?.scale,
            bounds.min,
            bounds.max,
            defaults.scale,
        ),
        theme: /^#[a-f0-9]{6}$/i.test(value?.theme)
            ? value.theme
            : defaults.theme,
        contrast: value?.contrast === true,
        motion: value?.motion === true,
        placement: Object.hasOwn(config.modes, value?.placement)
            ? value.placement
            : defaults.placement,
        ratio: clamp(
            value?.ratio,
            bounds.ratioMin,
            bounds.ratioMax,
            defaults.ratio,
        ),
    };
}

/**
 * A tab may be visible in one comparison slot at a time.
 */
export class DocumentOrder
{
    keys = [];
    active = null;
    peer = null;
    history = [];
    index = -1;

    Select(key, record = true)
    {
        if (!this.keys.includes(key))
        {
            this.keys.push(key);
        }
        if (key === this.peer)
        {
            this.peer = this.active;
        }
        this.active = key;
        if (record && this.history[this.index] !== key)
        {
            this.Append(key);
        }
    }

    ResetVisits()
    {
        this.history = [];
        this.index = -1;
    }

    Append(destination)
    {
        this.history.splice(
            this.index + 1,
            this.history.length,
            destination,
        );
        if (this.history.length > navigation.limit)
        {
            this.history.shift();
        }
        this.index = this.history.length - 1;
    }

    get workspace()
    {
        const current = this.history[this.index];
        return current?.workspace
            ? current
            : null;
    }

    Visit(context)
    {
        const current = this.workspace;
        // Sections announce their location before their first row has loaded.
        const sameEntry = current?.rules?.key === undefined
            || current.rules.key === context.rules?.key;
        if (current?.identity === context.identity && sameEntry)
        {
            this.history[this.index] = context;
            return;
        }
        this.Append(context);
    }

    Step(direction)
    {
        const next = this.index + direction;
        if (next < 0 || next >= this.history.length)
        {
            return false;
        }
        this.index = next;
        if (!this.workspace)
        {
            this.Select(this.history[next], false);
        }
        return true;
    }

    Compare(key)
    {
        this.peer = key !== this.active && this.keys.includes(key)
            ? key
            : null;
    }

    Close(key)
    {
        this.keys = this.keys.filter(item => item !== key);
        const prior = this.history.slice(0, this.index + 1).filter(item => item !== key);
        this.history = this.history.filter(item => item !== key);
        this.index = prior.length - 1;
        if (this.peer === key)
        {
            this.peer = null;
        }
        if (this.active === key)
        {
            this.active = null;
            const next = this.peer ?? prior.findLast(row => !row.workspace) ?? this.keys.at(-1);
            if (next)
            {
                this.Select(next, !this.workspace);
            }
        }
    }
}
