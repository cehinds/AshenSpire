import config from './inspectorDesigner.json' with { type: 'json' };
import layout from '../config/propertyLayout.json' with { type: 'json' };
import tools from '../config/sectionTools.json' with { type: 'json' };
import inspector from '../config/inspector.json' with { type: 'json' };
import { DomEvent, DomTag } from '../../kit/dom.js';
import { El } from '../kit/el.js';
import { FindRecord } from '../kinds/kindRecords.js';
import { KindOf } from '../kinds/kindRegistry.js';
import { GetLayoutName } from '../panels/panelsStore.js';
import { GalleryKind } from '../../../workingContext.js';
import { LayoutFor } from './propertyLayoutModel.js';
import { InspectorMode } from './designerModel.js';
import { BasicsRows } from './cardViewModel.js';
import {
    InspectedCard,
    InspectedItem,
    InspectedKind,
    InspectedRecord,
    ShownFieldIds,
} from './inspectorState.js';

const { classes, words } = config;
const { scopes } = layout;

function cardData(sectionId)
{
    const card = InspectedCard();
    if (!card)
    {
        return null;
    }
    const keys = tools.memory.codeKeys[sectionId] ?? tools.memory.keys[sectionId];
    const source = keys
        ? Object.fromEntries(keys.map(key => [key, card[key] ?? null]))
        : card;
    const basics = sectionId === inspector.ids.basics;
    const values = basics
        ? BasicsRows(card, ShownFieldIds()).map(({ id, value, source, weight }) =>
            ({ id, value, source, weight }))
        : undefined;
    return {
        id: card.id,
        sectionId,
        values,
        source,
        schema: basics
            ? inspector.basics.fields
            : tools.parts[sectionId],
    };
}

function sectionData(sectionId)
{
    const target = InspectedRecord();
    if (target)
    {
        const schema = KindOf(target.kind);
        return {
            target,
            sectionId,
            source: FindRecord(target.kind, target.id),
            schema: schema?.sections,
        };
    }
    return InspectedKind() === GalleryKind.Items
        ? { sectionId, source: InspectedItem() }
        : cardData(sectionId);
}

/** Looks up the active workspace's custom display metadata. */
export function CurrentDesign()
{
    const kind = InspectedRecord()?.kind ?? InspectedKind();
    return LayoutFor(GetLayoutName(), kind).design;
}

/** A section can follow the shared mode or keep its own inspection depth. */
export function SectionMode(sectionId, scope = scopes.primary)
{
    const rows = CurrentDesign()?.groups?.[scope];
    const own = rows?.find(entry => entry.id === sectionId);
    return InspectorMode(own?.mode);
}

/** Adds a lazy, read-only view of the selected source and schema in Developer mode. */
export function SectionExtras(sectionId, scope = scopes.primary)
{
    const mode = SectionMode(sectionId, scope);
    if (mode === config.essential)
    {
        const help = config.hints[sectionId];
        return help && !InspectedRecord() && InspectedKind() === GalleryKind.Cards
            ? [El(DomTag.Div, classes.note, help)]
            : [];
    }
    if (mode !== config.developer)
    {
        return [];
    }
    const details = El(DomTag.Details, classes.source);
    const source = El(DomTag.Pre);
    details.append(El(DomTag.Summary, '', words.source), source);
    details.addEventListener(DomEvent.Toggle, () =>
    {
        if (details.open)
        {
            source.textContent = JSON.stringify(sectionData(sectionId), null, config.jsonSpaces);
        }
    });
    return [details];
}

/** Applies modes to ordinary, floated and character-specific Inspector sections. */
export function DecorateMode(node, sectionId, scope = scopes.primary)
{
    node.dataset.inspectorMode = SectionMode(sectionId, scope);
    node.append(...SectionExtras(sectionId, scope));
    return node;
}
