// What the Upgrades section has beyond the numbers: + Add an upgraded effect, × to remove one,
// the upgraded text with its Auto switch, and a preview of the upgraded card face.
import inspector from '../config/inspector.json' with { type: 'json' };
import editConfig from '../../upgradeEdit.json' with { type: 'json' };
import { StudioText } from '../../../studioText.js';
import { DomEvent } from '../../kit/dom.js';
import { state } from '../../studioState.js';
import { TokenLabel } from '../../cardText.js';
import { BuildCardFace, FaceTextFor } from '../../cardFaceBuild.js';
import { LiveCardIdFor } from '../../cardModel.js';
import { IsUpgradeAutoText } from '../../upgradeAutoText.js';
import { UpgradeDivergesFromBase } from '../../upgradeEdit.js';
import { UpgradePreview } from '../../upgradePreview.js';
import { El } from '../kit/el.js';
import { ValuePicker } from '../kit/valuePicker.js';
import { AddLink, ToastWithUndo } from './inspectorUi.js';
import { EffectName } from './effectsViewModel.js';
import { StudioEdits } from './studioEdits.js';
import { EditWordsModal } from './textModal.js';

const {
    tags,
    classes,
    glyphs,
    studioSections,
} = inspector;
const { upgradeExtras } = studioSections;
const UPGRADE_TEXT = 'workspaceInspector.studio.upgrade';

/** What the rows read from outside the card: its upgraded text, its Auto state and the preview. */
export const DefaultUpgradeDeps = Object.freeze({
    upgradedTextOf: (def) => FaceTextFor(def, true),
    isAutoText: IsUpgradeAutoText,
    previewOn: () => UpgradePreview.upgraded,
});

function words(path, tokens)
{
    return StudioText(`${UPGRADE_TEXT}.${path}`, tokens);
}

function onOffChoices()
{
    return [
        {
            value: true,
            label: words('on'),
        },
        {
            value: false,
            label: words('off'),
        },
    ];
}

function textRow(def, auto, deps)
{
    const template = def.upgrade?.textTemplate ?? def.textTemplate ?? '';
    const shown = auto
        ? deps.upgradedTextOf(def)
        : template;
    return {
        id: upgradeExtras.ids.text,
        label: words('textLabel'),
        tip: words('textTip'),
        text: shown || words('textEmpty'),
        activate: true,
    };
}

function autoRow(auto)
{
    return {
        id: upgradeExtras.ids.auto,
        label: words('autoLabel'),
        tip: words('autoTip'),
        text: auto
            ? words('auto')
            : words('custom'),
        value: auto,
        choices: [
            {
                value: true,
                label: words('auto'),
            },
            {
                value: false,
                label: words('custom'),
            },
        ],
        action: upgradeExtras.actions.auto,
        args: [],
        searchable: upgradeExtras.searchable.auto,
        changed: upgradeExtras.changedKey,
    };
}

function previewRow(deps)
{
    const on = Boolean(deps.previewOn());
    return {
        id: upgradeExtras.ids.preview,
        label: words('previewLabel'),
        tip: words('previewTip'),
        text: on
            ? words('on')
            : words('off'),
        value: on,
        choices: onOffChoices(),
        action: upgradeExtras.actions.preview,
        args: [],
        searchable: upgradeExtras.searchable.preview,
        quiet: true,
    };
}

/** The upgraded text, its Auto switch and the preview switch, under the upgrade's numbers. */
export function UpgradeExtraRows(def, deps = DefaultUpgradeDeps)
{
    const auto = deps.isAutoText(def);
    return [
        textRow(def, auto, deps),
        autoRow(auto),
        previewRow(deps),
    ];
}

/** The effects and statuses an upgrade can add, as { value, label } with the kind as prefix. */
export function UpgradeAddChoices(statusKeys = Object.keys(state.scoring?.statuses || {}))
{
    const effects = editConfig.addableEffects.map((op) => (
        {
            value: `${upgradeExtras.effectPrefix}${op}`,
            label: EffectName(op),
        }
    ));
    const statuses = [...statusKeys].sort().map((status) => (
        {
            value: `${upgradeExtras.statusPrefix}${status}`,
            label: TokenLabel(status),
        }
    ));
    return [...effects, ...statuses];
}

function addPicked(card, choices, value)
{
    StudioEdits.upgradeAdd(card.id, value);
    const picked = choices.find((choice) => choice.value === value);
    ToastWithUndo(words('added', { name: picked?.label ?? value }));
}

/** 1-click Sync from base link when upgrade.effects or upgrade.triggers diverged from base. */
export function UpgradeSyncLink(card)
{
    if (!UpgradeDivergesFromBase(card))
    {
        return null;
    }
    const link = AddLink(
        words('syncLabel'),
        words('syncTip'),
        () =>
        {
            StudioEdits.upgradeSyncBase(card.id);
            ToastWithUndo(words('synced'));
        },
    );
    link.classList.add(upgradeExtras.classes.syncLink);
    return link;
}

/** The + Add link of the Upgrades label: it adds an effect or status to the upgraded card. */
export function UpgradeAddLink(card)
{
    return AddLink(
        words('add'),
        words('addTip'),
        (anchor) =>
        {
            const choices = UpgradeAddChoices();
            ValuePicker(
                anchor,
                choices,
                null,
                (value) => addPicked(card, choices, value),
                { placeholder: words('searchAdd') },
            );
        },
    );
}

/** The × of an effect row: removes that upgraded effect as one undoable edit. */
export function UpgradeRemoveButton(card, row)
{
    const button = El(tags.button, classes.remove, glyphs.remove);
    button.title = words('removeTip', { name: row.label });
    button.addEventListener(DomEvent.Click, (event) =>
    {
        event.stopPropagation();
        StudioEdits.upgradeRemove(card.id, row.removeIndex);
        ToastWithUndo(words('removed', { name: row.label }));
    });
    return button;
}

/** The text row's click: the upgraded text in a modal; applying it keeps the words as typed. */
export async function EditUpgradeText(card, deps = DefaultUpgradeDeps)
{
    const template = card.upgrade?.textTemplate ?? card.textTemplate ?? '';
    const shown = deps.isAutoText(card)
        ? deps.upgradedTextOf(card)
        : template;
    const text = await EditWordsModal({
        title: words('textEditTitle'),
        confirm: words('textApply'),
        label: words('textLabel'),
        value: shown,
    });
    if (text === null)
    {
        return;
    }
    StudioEdits.upgradeText(card.id, text);
    ToastWithUndo(words('textChanged'));
}

/** The upgraded card face while Preview is on; null while it is off. */
export function UpgradeFaceNode(card, deps = DefaultUpgradeDeps)
{
    if (!deps.previewOn())
    {
        return null;
    }
    const face = BuildCardFace(card, LiveCardIdFor(card), true);
    if (!face)
    {
        return null;
    }
    const host = El(tags.div, upgradeExtras.classes.faceHost);
    Object.assign(host.style, upgradeExtras.faceStyle);
    const frame = El(tags.div, upgradeExtras.classes.faceFrame);
    frame.append(face);
    host.append(frame);
    return host;
}

