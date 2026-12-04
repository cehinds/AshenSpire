// When and how the Git pane reads the server: only while it is shown or when asked, and one
// request at a time. No Studio imports.
const NOT_BUSY = false;
const BUSY = true;

/**
 * deps: { load(): Promise<{ branches, current, unavailable }>, render(state) }; render is given
 * the last answer plus busy. Returns { SetVisible, Request, Run }.
 */
export function CreateGitRefresher({ load, render })
{
    let isVisible = false;
    let isBusy = NOT_BUSY;
    let last = {
        branches: [],
        current: '',
        unavailable: false,
    };
    const draw = () => render({ ...last, busy: isBusy });
    const read = async () =>
    {
        last = await load();
        isBusy = NOT_BUSY;
        draw();
    };
    const Request = () =>
    {
        if (!isVisible || isBusy)
        {
            return;
        }
        isBusy = BUSY;
        draw();
        read();
    };
    return {
        Request,
        SetVisible(value)
        {
            isVisible = value;
            Request();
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
            await task();
            isBusy = NOT_BUSY;
            Request();
        },
    };
}
