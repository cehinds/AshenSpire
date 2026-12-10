// What the row's Save split button, Restore and its menu do: save one attribute, restore it to
// its saved version, and download, export or import it. The page-level save comes in as `context`.
import systemsConfig from './kit/systemsStudio.json' with { type: 'json' };
import saveConfig from './attributeSaveModel.json' with { type: 'json' };
import {
    attributeMigrationConfig,
} from '../../../src/content/generated/attributeMigrationConfig.js';
import { SystemsText } from './kit/systemsText.js';
import { Toast } from './toast.js';
import { CheckAttribute } from './attributeCodeChecks.js';
import {
    AttributeExportDocument,
    ReadAttributeImport,
} from './attributeSaveModel.js';
import { SetGovernedStats } from './attributeGovernedStats.js';
import {
    DomEvent,
    DomTag,
    InputType,
} from './kit/dom.js';

const LIST = systemsConfig.attributeDefaults.listView;
const TEXTS = saveConfig.texts;
const ATTRIBUTE_CODE_PATH = [LIST.checkPathName];

function listText(name, tokens)
{
    return SystemsText([LIST.textPath, name].join(LIST.pathJoin), tokens);
}

function saveText(name, tokens)
{
    return listText([LIST.saveMenuTextName, name].join(LIST.pathJoin), tokens);
}

function transferText(name, tokens)
{
    return listText([LIST.transferTextName, name].join(LIST.pathJoin), tokens);
}

/** Downloads the value as a JSON file of that name. */
export function DownloadJson(fileName, value)
{
    const text = JSON.stringify(value, null, saveConfig.file.indent);
    const link = document.createElement(DomTag.Anchor);
    link.href = URL.createObjectURL(new Blob([text], { type: saveConfig.file.mime }));
    link.download = fileName;
    link.click();
    URL.revokeObjectURL(link.href);
}

/** Opens a file picker and hands the chosen file's text to onText. */
export function PickTextFile(onText)
{
    const input = document.createElement(DomTag.Input);
    input.type = InputType.file;
    input.accept = saveConfig.file.accept;
    input.addEventListener(DomEvent.Change, async () =>
    {
        const file = input.files?.[0];
        if (file)
        {
            onText(await file.text());
        }
    });
    input.click();
}

function problemText(problem)
{
    return Object.values(saveConfig.problems).includes(problem)
        ? transferText(problem)
        : problem;
}

function withWeights(rules, attributeId, governs)
{
    const governed = SetGovernedStats(
        rules,
        attributeId,
        Object.keys(governs),
        attributeMigrationConfig.defaultWeight,
    );
    return Object.fromEntries(
        Object.entries(governed).map(([statId, row]) => [
            statId,
            Object.hasOwn(governs, statId)
                ? {
                    ...row,
                    [attributeId]: governs[statId],
                }
                : row,
        ]),
    );
}

/**
 * The handlers the row's save controls call. `context` holds the Studio `state`, `pushUndo`,
 * `render`, `saveOne(id)` (posts one attribute), `restoreOne(id)` and `afterChange`.
 */
export function CreateSaveHandlers(context)
{
    const { state } = context;
    const applyImport = (attribute, text) =>
    {
        const result = ReadAttributeImport(
            text,
            attribute.id,
            value => CheckAttribute(value, {
                path: ATTRIBUTE_CODE_PATH,
                currentId: attribute.id,
            }),
        );
        if (result.problem)
        {
            Toast(
                transferText(TEXTS.importFailed, { message: problemText(result.problem) }),
                systemsConfig.toastLevels.error,
            );
            return;
        }
        context.pushUndo();
        state.attributes[state.attributes.indexOf(attribute)] = result.attribute;
        state.derivedStatRules = {
            ...state.derivedStatRules,
            rules: withWeights(state.derivedStatRules?.rules, attribute.id, result.governs),
        };
        context.afterChange();
        context.render();
        Toast(transferText(TEXTS.imported, { id: attribute.id }));
    };
    const entries = attribute => () => [
        {
            label: saveText(TEXTS.saveAsJson),
            onPick: () => DownloadJson(attribute.id + saveConfig.file.attributeSuffix, attribute),
        },
        {
            label: saveText(TEXTS.exportAll),
            onPick: () => DownloadJson(
                attribute.id + saveConfig.file.exportSuffix,
                AttributeExportDocument(attribute, state.derivedStatRules?.rules),
            ),
        },
        {
            label: saveText(TEXTS.importFile),
            onPick: () => PickTextFile(text => applyImport(attribute, text)),
        },
        {
            label: saveText(TEXTS.load),
            title: saveText(TEXTS.loadNone),
            disabled: true,
            onPick: () => undefined,
        },
    ];
    return {
        onSave: id => context.saveOne(id),
        onRevert: id => context.restoreOne(id),
        saveEntries: entries,
    };
}
