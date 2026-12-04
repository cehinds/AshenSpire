// When and how the Git pane reads the server: while it is shown, or when asked (Refresh always
// reads), one request at a time. A read that fails ends the busy state. No Studio imports.
const NOT_BUSY = false;
const BUSY = true;
const UNAVAILABLE = Object.freeze({
    branches: [],
    current: '',
    unavailable: true,
});

/**
 * deps: { load(): Promise<{ branches, current, unavailable }>, render(state) }; render is given
 * the last answer plus busy and whether anything was read yet. Returns { SetVisible, Request,
 * Refresh, Run }.
 */
export function CreateGitRefresher({ load, render })
{
    let isVisible = false;
    let isBusy = NOT_BUSY;
    let hasRead = false;
    let last = {
        branches: [],
        current: '',
        unavailable: false,
    };
    const draw = () => render({
        ...last,
        busy: isBusy,
        hasRead,
    });
    const read = async () =>
    {
        try
        {
            last = await load();
        }
        catch
        {
            last = UNAVAILABLE;
        }
        hasRead = true;
        isBusy = NOT_BUSY;
        draw();
    };
    const Refresh = () =>
    {
        if (isBusy)
        {
            return;
        }
        isBusy = BUSY;
        draw();
        read();
    };
    const Request = () =>
    {
        if (isVisible)
        {
            Refresh();
        }
    };
    return {
        Request,
        Refresh,
        Draw: draw,
        SetVisible(value)
        {
            const becameVisible = value && !isVisible;
            isVisible = value;
            if (becameVisible && !hasRead)
            {
                Refresh();
            }
        },
        /** Runs a server action alone (no read meanwhile), then reads the branches again. */
        async Run(task)
        {
            if (isBusy)
            {
                return;
            }
            isBusy = BUSY;
            draw();
            try
            {
                await task();
            }
            finally
            {
                isBusy = NOT_BUSY;
            }
            Refresh();
        },
    };
}
