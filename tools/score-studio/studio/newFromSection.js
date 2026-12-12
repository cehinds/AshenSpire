// Opens a Game rules section at its New row. The editor is loaded on first use, so menus and
// gallery tiles that call this do not pull the whole page state in when they load.
import config from './newFromSection.json' with { type: 'json' };
import { RevealRulesPane } from './workspace/menus/rulesPaneReveal.js';

const EDITOR_HOST = config.editorHost;

/** Shows the Game rules tab, the section and its New row; false when it has no templates. */
export async function NewFromSection(sectionId)
{
    RevealRulesPane();
    const host = await import(EDITOR_HOST);
    return host.NewFromSection(sectionId);
}
