// The values a field has held while a tag is being made: the first one, every Auto result and
// every hand edit. Stepping back and forward moves through them; a new value drops what lay ahead.
import config from './autoField.json' with { type: 'json' };

const FIRST_INDEX = 0;
const STEP = 1;
const MINIMUM_FOR_STEPPING = config.minimumForStepping;

export class FieldHistory
{
    constructor(initial)
    {
        this.entries = [initial];
        this.index = FIRST_INDEX;
    }

    get value()
    {
        return this.entries[this.index];
    }

    get count()
    {
        return this.entries.length;
    }

    get canStep()
    {
        return this.count >= MINIMUM_FOR_STEPPING;
    }

    get canBack()
    {
        return this.index > FIRST_INDEX;
    }

    get canForward()
    {
        return this.index < this.count - STEP;
    }

    /** Adds a value as the newest entry and drops any forward entries; false when unchanged. */
    Push(value)
    {
        if (value === this.value)
        {
            return false;
        }
        this.entries = [...this.entries.slice(FIRST_INDEX, this.index + STEP), value];
        this.index = this.count - STEP;
        return true;
    }

    /** Steps back from what the field shows now; an unrecorded edit is kept first. */
    BackFrom(shown)
    {
        this.Push(shown);
        return this.Back();
    }

    ForwardFrom(shown)
    {
        this.Push(shown);
        return this.Forward();
    }

    Back()
    {
        if (this.canBack)
        {
            this.index -= STEP;
        }
        return this.value;
    }

    Forward()
    {
        if (this.canForward)
        {
            this.index += STEP;
        }
        return this.value;
    }
}
