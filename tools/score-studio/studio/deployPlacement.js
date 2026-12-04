// Where the Deploy & Lists pane lives: the dock workspace's Deploy pane while the workspace is on,
// else the dock kit. The kit is made on first need and taken out again when the workspace is on.
import {
    DockHostForRole,
    DockRoles,
    OnDockModeChange,
    RevealRole,
} from './dock/dockWorkspace.js';

export class DeployPlacement
{
    #pane;
    #createKit;
    #kit = null;

    /** `createKit()` returns the dock kit pane (with Mount, Detach and Reveal) for `pane`. */
    constructor(pane, createKit)
    {
        this.#pane = pane;
        this.#createKit = createKit;
        this.Place();
        OnDockModeChange(() => this.Place());
    }

    Place()
    {
        const host = DockHostForRole(DockRoles.deployLists);
        if (host)
        {
            this.#kit?.Detach();
            host.append(this.#pane.Element);
            return;
        }
        this.#kit ??= this.#createKit();
        this.#kit.Mount();
    }

    Reveal()
    {
        if (!RevealRole(DockRoles.deployLists))
        {
            this.#kit?.Reveal();
        }
    }
}
