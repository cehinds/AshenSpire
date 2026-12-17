// What the four navigation actions do to a record, and their registration as tile actions so
// every menu that lists them (gallery tile, Inspector header, Explorer row) runs the same code.
import nav from '../config/nav.json' with { type: 'json' };
import { StudioText } from '../../../studioText.js';
import { SetTileActionHandler } from '../../kit/tileActions.js';
import { WorkspaceToast } from '../kit/toast.js';
import { RecordName } from '../kinds/kindRecords.js';
import { OpenRecordJson } from './navCode.js';
import { ShowGoToCode } from './navGoToCode.js';
import { PeekRecordJson } from './navPeek.js';
import { FindRecordReferences } from './navReferences.js';
import { WatchPointer } from './navAnchor.js';
import { InstallRelatedCode } from './relatedCode.js';

export { RelatedCodeLocations } from './relatedCode.js';

const { actions } = nav;
const TOAST_ROOT = `${nav.textRoot}.toasts`;

/** Selects the record and opens its JSON in the Code view (F12). */
export function GoToJson({ kind, id })
{
    if (!OpenRecordJson(kind, id))
    {
        WorkspaceToast(StudioText(`${TOAST_ROOT}.noJson`, { name: RecordName(kind, id) }), null);
    }
}

/** Shows the record's JSON in a popup, editable (Alt+F12). */
export function PeekJson({ kind, id, tile })
{
    PeekRecordJson(kind, id, tile);
}

/** Opens the menu of the code that runs the record. */
export function GoToCode({ kind, id, tile })
{
    ShowGoToCode(kind, id, tile);
}

/** Lists the records that refer to this one (Shift+F12). */
export function FindReferences({ kind, id, tile })
{
    FindRecordReferences(kind, id, tile);
}

/** The four actions by the id the kind files list in their menus. */
export const NavigationActions = Object.freeze({
    [actions.goToJson]: GoToJson,
    [actions.peekJson]: PeekJson,
    [actions.goToCode]: GoToCode,
    [actions.findReferences]: FindReferences,
});

/** Registers the four actions with the tile kit and starts remembering the pointer. */
export function InstallNavigation()
{
    WatchPointer();
    InstallRelatedCode();
    for (const [name, handler] of Object.entries(NavigationActions))
    {
        SetTileActionHandler(name, handler);
    }
}
