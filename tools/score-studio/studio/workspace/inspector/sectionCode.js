// The </> button of a section label: opens the card's JSON in the Code view with this section's
// keys selected, so the code and the screen stay linked.
import explorer from '../config/explorer.json' with { type: 'json' };
import tools from '../config/sectionTools.json' with { type: 'json' };
import { StudioText } from '../../../studioText.js';
import { RevealKeys } from '../code/codeView.js';
import { OpenTab } from '../code/codeState.js';
import { CurrentExplorerFiles } from '../explorer/explorerSource.js';
import { RevealPane } from '../hosted/revealPane.js';
import { WorkspaceToast } from '../kit/toast.js';
import { TitleOf } from '../panels/panelsContext.js';
import { GetPanels } from '../panels/panelsStore.js';

const { kinds, panes } = explorer;
const SECTION_TEXT = 'workspaceInspector.section';

function cardFile(card)
{
    return CurrentExplorerFiles()
        .find((file) => file.kind === kinds.card && file.ref === card.id);
}

/** Opens the card's JSON in Code with the section's keys selected; false when it has no file. */
export function OpenSectionInCode(sectionId, card)
{
    const name = TitleOf(GetPanels(), sectionId);
    const file = cardFile(card);
    if (!file)
    {
        WorkspaceToast(
            `${name}: ${StudioText(`${SECTION_TEXT}.codeNoFile`)}`,
            null,
        );
        return false;
    }
    RevealKeys(file.path, tools.memory.keys[sectionId]);
    OpenTab(file);
    RevealPane(panes.code);
    WorkspaceToast(
        StudioText(`${SECTION_TEXT}.codeOpened`, {
            card: card.name,
            name,
        }),
        null,
    );
    return true;
}
