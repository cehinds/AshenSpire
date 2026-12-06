// Find references: a popup listing the records that point at this one, each a row that opens it.
import nav from '../config/nav.json' with { type: 'json' };
import kit from '../config/kit.json' with { type: 'json' };
import { StudioText } from '../../../studioText.js';
import { DomEvent } from '../../kit/dom.js';
import { OpenEntry } from '../gallery/galleryActions.js';
import { Kinds } from '../kinds/kindRegistry.js';
import { RecordName, RecordsOf } from '../kinds/kindRecords.js';
import { El } from '../kit/el.js';
import { NavAnchor } from './navAnchor.js';
import { CloseNavPopup, OpenNavPopup } from './navPopup.js';
import { ReferencesTo } from './navData.js';

const { classes } = nav.popup;
const TEXT_ROOT = `${nav.textRoot}.references`;
const BADGE_TEXT = 'workspaceGallery.badge';
const NO_REFERENCES = 0;

function words(key, tokens)
{
    return StudioText(`${TEXT_ROOT}.${key}`, tokens);
}

function referenceRow(reference)
{
    const row = El(kit.tags.button, classes.row);
    row.type = kit.tags.button;
    row.title = words('open', { name: reference.name });
    row.append(
        El(kit.tags.span, classes.rowKind, StudioText(`${BADGE_TEXT}.${reference.kind}`)),
        El(kit.tags.span, classes.rowName, reference.name),
        El(kit.tags.span, classes.rowPath, words('where', { path: reference.path })),
    );
    row.addEventListener(DomEvent.Click, () =>
    {
        CloseNavPopup();
        OpenEntry({
            kind: reference.kind,
            id: reference.id,
        });
    });
    return row;
}

function referencesBody(references, name)
{
    const body = El(kit.tags.div);
    if (references.length === NO_REFERENCES)
    {
        body.append(El(kit.tags.div, classes.notice, words('none', { name })));
        return body;
    }
    body.append(...references.map(referenceRow));
    return body;
}

/** Lists what refers to the record in a popup; returns how many references there are. */
export function FindRecordReferences(kindId, id, tile)
{
    const name = RecordName(kindId, id);
    const references = ReferencesTo(kindId, id, Kinds(), RecordsOf);
    const foot = El(kit.tags.div, classes.notice, words('count', { count: references.length }));
    OpenNavPopup({
        title: words('title', { name }),
        anchor: NavAnchor(tile),
        body: referencesBody(references, name),
        foot,
    });
    return references.length;
}
