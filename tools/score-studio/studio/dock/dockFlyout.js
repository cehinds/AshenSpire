// Which auto hide pane, if any, is slid out over the workspace. Pure state, no DOM.
export class FlyoutState
{
    #zone = null;
    #paneId = null;

    get Zone()
    {
        return this.#zone;
    }

    get PaneId()
    {
        return this.#paneId;
    }

    get IsOpen()
    {
        return this.#zone !== null;
    }

    Open(zone, paneId)
    {
        this.#zone = zone;
        this.#paneId = paneId;
    }

    Close()
    {
        this.#zone = null;
        this.#paneId = null;
    }

    /** Opens the pane, or closes the flyout when that same pane is already out. */
    Toggle(zone, paneId)
    {
        if (this.#zone === zone && this.#paneId === paneId)
        {
            this.Close();
            return;
        }
        this.Open(zone, paneId);
    }

    /** Closes the flyout unless `isValid(zone, paneId)` still holds; returns whether it is open. */
    Validate(isValid)
    {
        if (this.IsOpen && !isValid(this.#zone, this.#paneId))
        {
            this.Close();
        }
        return this.IsOpen;
    }
}
