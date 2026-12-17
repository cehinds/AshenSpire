// The sections only Studio has (Upgrades, Appearances, Art layers, Override, Score parts), drawn
// after Card text in the mockup's section chrome: one node under Properties that holds a label
// and rows per section. The panels' section binding makes each label fold and reorder.
import layout from '../config/propertyLayout.json' with { type: 'json' };
import inspector from '../config/inspector.json' with { type: 'json' };
import { DomTag } from '../../kit/dom.js';
import { SectionExtras, SectionMode } from './designerModes.js';
import { FavoriteRows } from './designerActions.js';
import { StudioText } from '../../../studioText.js';
import { El } from '../kit/el.js';
import { BindSections } from '../panels/panelsSections.js';
import sections from '../config/sections.json' with { type: 'json' };
import { ArtContent, ArtHeaderTools, BindArtReorder } from './artSection.js';
import { ChoiceRowNode } from './choiceRows.js';
import { MutedLine } from './inspectorUi.js';
import { DecorateSectionLabel } from './sectionChrome.js';
import { ApplyStudioChoice } from './studioApply.js';
import {
    EditUpgradeText,
    UpgradeAddLink,
    UpgradeExtraRows,
    UpgradeFaceNode,
    UpgradeRemoveButton,
    UpgradeSyncLink,
} from './upgradeExtras.js';
import {
    AppearanceRows,
    OverrideRows,
    PartRows,
    UpgradeRows,
} from './studioViewModel.js';

const {
    classes,
    attributes,
    studioSections,
} = inspector;
const STUDIO_TEXT = studioSections.textPath;
const PATH_SEP = studioSections.pathSeparator;
const ART_SECTION = studioSections.artId;
const UPGRADES_SECTION = studioSections.upgradesId;
const { sectionSubPaths } = studioSections;
const RowBuilders = Object.freeze({
    upgrades: (card) => [...UpgradeRows(card), ...UpgradeExtraRows(card)],
    appearances: AppearanceRows,
    override: OverrideRows,
    scoreParts: PartRows,
});

function studioWords(path, tokens)
{
    return StudioText([STUDIO_TEXT, path].join(PATH_SEP), tokens);
}

function rowNode(card, row)
{
    return ChoiceRowNode(
        row,
        {
            columns: studioSections.columns,
            labelWidth: studioSections.labelWidth,
        },
        {
            apply: (picked, value) => ApplyStudioChoice(card, picked, value),
            placeholder: studioWords(studioSections.typeNumberWordKey),
            activate: () => EditUpgradeText(card),
            remove: (row) => UpgradeRemoveButton(card, row),
        },
    );
}

function labelNode(card, sectionId)
{
    const label = El(DomTag.Div, classes.sectionLabel);
    const name = studioWords([sectionSubPaths.sections, sectionId].join(PATH_SEP));
    label.dataset[sections.attributes.nameData] = name;
    label.dataset[layout.attributes.sectionId] = sectionId;
    label.append(El(DomTag.Span, '', name));
    const sync = sectionId === UPGRADES_SECTION
        ? UpgradeSyncLink(card)
        : null;
    const leading = [];
    if (sectionId === UPGRADES_SECTION)
    {
        leading.push(UpgradeAddLink(card));
        if (sync)
        {
            leading.push(sync);
        }
    }
    else if (sectionId === ART_SECTION)
    {
        leading.push(...ArtHeaderTools(card));
    }
    DecorateSectionLabel(label, sectionId, card, leading);
    return label;
}

function rowContent(card, sectionId)
{
    const rows = FavoriteRows(sectionId, RowBuilders[sectionId](card));
    return rows.length
        ? rows.map((row) => rowNode(card, row))
        : [MutedLine(studioWords([sectionId, studioSections.noneWordId].join(PATH_SEP)))];
}

function sectionNodes(card, sectionId)
{
    const content = sectionId === ART_SECTION
        ? ArtContent(card)
        : rowContent(card, sectionId);
    const face = sectionId === UPGRADES_SECTION
        ? UpgradeFaceNode(card)
        : null;
    const label = labelNode(card, sectionId);
    label.dataset.inspectorMode = SectionMode(sectionId, layout.scopes.studio);
    return [
        label,
        ...content,
        ...SectionExtras(sectionId, layout.scopes.studio),
        ...(face
            ? [face]
            : []),
    ];
}

function studioNode(card)
{
    const node = El(DomTag.Section, studioSections.classes.node);
    node.dataset[attributes.node] = studioSections.nodeId;
    const rows = El(DomTag.Div, studioSections.classes.rows);
    studioSections.order.forEach((sectionId) => rows.append(...sectionNodes(card, sectionId)));
    node.append(rows);
    BindArtReorder(rows, card);
    return {
        node,
        rows,
    };
}

/** Adds the Studio-only sections to Properties' body for the card; nothing without a card. */
export function DrawStudioSections(body, card)
{
    if (!card)
    {
        return;
    }
    const { node, rows } = studioNode(card);
    body.append(node);
    BindSections(rows, studioSections.hostId);
}

/**
 * The Studio-only sections drawn off screen with every section in place and nothing bound, for
 * a section that tears off to take its label and rows from; null without a card.
 */
export function RenderStudioHost(card)
{
    return card
        ? studioNode(card).node
        : null;
}
