// What each section head's controls do: save the section's file, the Save menu (JSON, export,
// import), the + and the ⋮ menu. The page's own actions come in through `context`.
import systemsConfig from './kit/systemsStudio.json' with { type: 'json' };
import config from './attributeSectionUi.json' with { type: 'json' };
import saveConfig from './attributeSaveModel.json' with { type: 'json' };
import { SystemsText } from './kit/systemsText.js';
import { Toast } from './toast.js';
import {
    SectionHeadHtml,
    UpdateSectionHead,
} from './kit/components/sectionHead.js';
import { DownloadJson, PickTextFile } from './attributeSaveUi.js';
import { DivHtml } from './kit/components/pane.js';

const SECTIONS = config.sections;
const GROUPS = config.groups;
const TOKENS = config.tokens;
const WORDS = config.words;
const LIST = systemsConfig.attributeDefaults.listView;

function sectionText(group, name, tokens)
{
    const parts = [config.textPath];
    if (group)
    {
        parts.push(group);
    }
    parts.push(name);
    return SystemsText(parts.join(config.pathJoin), tokens);
}

function readoutText()
{
    return [...document.querySelectorAll(config.readoutSelector)]
        .map(card => card.textContent.trim())
        .join(config.readoutJoin);
}

function head(name)
{
    return sectionText(null, name);
}

function nameOf(section)
{
    return sectionText(GROUPS.names, section);
}

/** The head row html of a section; withSave and withAdd choose which controls it shows. */
export function SectionHead({
    id,
    title,
    codeHtml,
    flags,
    withSave = true,
    withAdd = false,
})
{
    return SectionHeadHtml({
        id,
        title,
        codeHtml,
        flags,
        text: {
            dirtyMark: head(WORDS.dirtyMark),
            savedFlash: head(WORDS.savedFlash),
        },
        save: withSave
            ? {
                label: head(WORDS.saveLabel),
                menuLabel: head(WORDS.saveMenuGlyph),
                saveTip: head(WORDS.saveTip),
                menuTip: head(WORDS.saveMenuTip),
            }
            : null,
        add: withAdd
            ? {
                glyph: head(WORDS.addGlyph),
                tip: head(config.addTips[id]),
            }
            : null,
        menu: {
            glyph: head(WORDS.menuGlyph),
            tip: head(WORDS.menuTip),
        },
    });
}

function menuEntry(name, onPick, disabled = false)
{
    return {
        label: sectionText(GROUPS.menu, name),
        disabled,
        onPick,
    };
}

function toast(name, tokens)
{
    Toast(sectionText(GROUPS.toasts, name, tokens));
}

/** Tells the owner a section was saved and how many files were rebuilt. */
export function ToastSectionSaved(id, count)
{
    toast(WORDS.saved, {
        [TOKENS.name]: nameOf(id),
        [TOKENS.count]: count,
    });
}

/**
 * The handlers of one section's head. context: state, pushUndo, render, afterChange,
 * saveSection(id), readSection(id), applyJson(id, value), resetSection(id), plus the page's
 * actions (addAttribute, migrate, addRule, presets, setFormulaGroups, resetInputs, readout).
 */
export function CreateSectionHandlers(context, id)
{
    const name = nameOf(id);
    const copyJson = async () =>
    {
        const text = JSON.stringify(context.readSection(id), null, saveConfig.file.indent);
        await navigator.clipboard.writeText(text);
        toast(WORDS.copied, { [TOKENS.name]: name });
    };
    const importFile = text =>
    {
        let value;
        try
        {
            const parsed = JSON.parse(text);
            value = parsed?.[config.exportFields.kind] === config.exportKind
                ? parsed[config.exportFields.value]
                : parsed;
        }
        catch (error)
        {
            toast(WORDS.importFailed, { [TOKENS.message]: error.message });
            return;
        }
        const problem = context.applyJson(id, value);
        if (problem)
        {
            toast(WORDS.importFailed, { [TOKENS.message]: problem });
            return;
        }
        toast(WORDS.imported, { [TOKENS.name]: name });
    };
    const saveEntries = () => [
        {
            label: sectionText(GROUPS.saveMenu, WORDS.saveAsJson),
            onPick: () => DownloadJson(id + config.fileSuffix, context.readSection(id)),
        },
        {
            label: sectionText(GROUPS.saveMenu, WORDS.exportSection),
            onPick: () => DownloadJson(id + config.exportSuffix, {
                [config.exportFields.kind]: config.exportKind,
                [config.exportFields.section]: id,
                [config.exportFields.value]: context.readSection(id),
            }),
        },
        {
            label: sectionText(GROUPS.saveMenu, WORDS.importFile),
            onPick: () => PickTextFile(importFile),
        },
        {
            label: sectionText(GROUPS.saveMenu, WORDS.load),
            title: sectionText(GROUPS.saveMenu, WORDS.loadNone),
            disabled: true,
            onPick: () => undefined,
        },
    ];
    const resetEntry = menuEntry(WORDS.reset, () =>
    {
        context.resetSection(id);
        toast(WORDS.reset, { [TOKENS.name]: name });
    });
    const copyEntry = menuEntry(WORDS.copyJson, copyJson);
    const menus = {
        [SECTIONS.list]: () => [
            menuEntry(WORDS.addAttribute, context.addAttribute),
            menuEntry(WORDS.migrate, context.migrate),
            menuEntry(WORDS.collapseRows, context.collapseRows),
            resetEntry,
            copyEntry,
        ],
        [SECTIONS.formulas]: () => [
            menuEntry(WORDS.expandAll, () => context.setFormulaGroups(true)),
            menuEntry(WORDS.collapseAll, () => context.setFormulaGroups(false)),
            resetEntry,
            copyEntry,
        ],
        [SECTIONS.triggers]: () => [
            menuEntry(WORDS.addRule, context.addRule),
            ...context.presets().map(preset => ({
                label: sectionText(GROUPS.menu, WORDS.addPreset) + config.presetJoin + preset.label,
                onPick: preset.add,
            })),
            resetEntry,
            copyEntry,
        ],
        [SECTIONS.calculator]: () => [
            menuEntry(WORDS.resetInputs, context.resetInputs),
            menuEntry(WORDS.copyReadout, async () =>
            {
                await navigator.clipboard.writeText(readoutText());
                toast(WORDS.copied, { [TOKENS.name]: name });
            }),
        ],
    };
    const adds = {
        [SECTIONS.list]: context.addAttribute,
        [SECTIONS.triggers]: context.addRule,
    };
    return {
        onSave: () => context.saveSection(id),
        saveEntries,
        onAdd: adds[id],
        menuEntries: menus[id],
    };
}

/** One section: its head, then its body, in a box of its own so folding one leaves the rest. */
export function SectionBlockHtml({
    id,
    headHtml,
    bodyHtml,
})
{
    return DivHtml({
        id: config.containerIdPrefix + id,
        className: config.sectionClass,
        content: [headHtml, bodyHtml],
    });
}

/** The box SectionBlockHtml drew for the section, inside root. */
export function SectionBlockOf(root, id)
{
    return root.querySelector(config.idSelectorPrefix + config.containerIdPrefix + id);
}

/** Brings a head already on the page up to date in place. */
export function UpdateHead(headElement, { title, flags })
{
    UpdateSectionHead(headElement, {
        title,
        flags,
        text: {
            dirtyMark: head(WORDS.dirtyMark),
            savedFlash: head(WORDS.savedFlash),
        },
    });
}
