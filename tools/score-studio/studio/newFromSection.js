// Opens a Game rules section at its New row. The editor is loaded on first use, so menus and
// gallery tiles that call this do not pull the whole page state in when they load.
const EDITOR_HOST = './gameRulesHost.js';

/** Shows the section and opens its New row; false when the section has no templates. */
export async function NewFromSection(sectionId)
{
    const host = await import(EDITOR_HOST);
    return host.NewFromSection(sectionId);
}
