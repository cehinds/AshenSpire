// Save As, Export, Load and Import for the attribute set: their dialogs and file handling. The
// page hands in what to read and how to apply; nothing here touches the page's state itself.
import config from './attributeTransferUi.json' with { type: 'json' };
import systemsConfig from './kit/systemsStudio.json' with { type: 'json' };
import {
    AttributesDocument,
    AttributesFileName,
    AttributesSlug,
    ReadAttributesDocument,
} from './attributeTransfer.js';
import { SystemsText } from './kit/systemsText.js';
import {
    DomEvent,
    DomTag,
    InputType,
} from './kit/dom.js';
import { Toast } from './toast.js';
import {
    DialogValues,
    Render,
    RenderActions,
    RenderButton,
    RenderDialog,
    RenderHeading,
    RenderNameField,
    RenderNote,
    RenderSelectField,
    ShowDialog,
} from '../dialogKit.js';

const WORDS = config.words;
const TOKENS = config.tokens;
const FIELDS = config.fields;
const FILE = config.file;
const ENDPOINT = systemsConfig.endpoints.attributesPresets;
const HTTP = systemsConfig.http;
const JSON_HEADERS = { [HTTP.contentTypeHeader]: HTTP.jsonMime };
const NONE = systemsConfig.emptyCount;

function text(name, tokens)
{
    return SystemsText([config.textPath, name].join(config.pathJoin), tokens);
}

function say(name, tokens)
{
    Toast(text(name, tokens));
}

function problemText(read)
{
    const group = [config.textPath, WORDS.problems, read.problem].join(config.pathJoin);
    return SystemsText(group, { [TOKENS.detail]: read.detail });
}

function buttons(confirmWord)
{
    return RenderActions([
        RenderButton({
            label: text(WORDS.cancel),
            value: DialogValues.cancel,
            validates: false,
        }),
        RenderButton({
            label: text(confirmWord),
            value: DialogValues.create,
            primary: true,
        }),
    ]);
}

async function askName(headingWord, confirmWord, value)
{
    const { value: answer, formData } = await ShowDialog(RenderDialog([
        RenderHeading(text(headingWord)),
        RenderNameField({
            name: FIELDS.name,
            label: text(WORDS.nameLabel),
            placeholder: text(WORDS.namePlaceholder),
            value,
        }),
        buttons(confirmWord),
    ]));
    if (answer !== DialogValues.create)
    {
        return null;
    }
    return String(formData.get(FIELDS.name)).trim();
}

async function readReply(response)
{
    const data = await response.json();
    if (!response.ok || !data.ok)
    {
        throw new Error(data.error || String(response.status));
    }
    return data;
}

function download(document, fileName)
{
    const link = Render({
        tag: DomTag.Anchor,
        href: URL.createObjectURL(new Blob(
            [JSON.stringify(document, null, FILE.indent)],
            { type: FILE.mime },
        )),
        download: fileName,
    });
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), FILE.revokeDelayMs);
}

async function confirmReplace(name)
{
    const { value } = await ShowDialog(RenderDialog([
        RenderHeading(text(WORDS.overwriteHeading, { [TOKENS.name]: name })),
        RenderNote(text(WORDS.overwriteNote)),
        buttons(WORDS.replace),
    ]));
    return value === DialogValues.create;
}

async function isNameTaken(name)
{
    const { presets } = await readReply(await fetch(ENDPOINT));
    return presets.some(preset => preset.slug === AttributesSlug(name));
}

/** Saves the live set under a name in the game's attribute set folder. */
export async function SaveAttributesAs(context)
{
    const name = await askName(WORDS.saveAsHeading, WORDS.saveAs, config.defaultName);
    if (name === null)
    {
        return;
    }
    try
    {
        const replacing = await isNameTaken(name);
        if (replacing && !await confirmReplace(name))
        {
            return;
        }
        const reply = await readReply(await fetch(ENDPOINT, {
            method: HTTP.methodPost,
            headers: JSON_HEADERS,
            body: JSON.stringify({
                name,
                document: AttributesDocument(context.read()),
                overwrite: replacing,
            }),
        }));
        const [writtenPath] = reply.written;
        say(WORDS.savedAs, { [TOKENS.name]: name, [TOKENS.fileName]: writtenPath });
    }
    catch (error)
    {
        say(WORDS.saveFailed, { [TOKENS.message]: error.message });
    }
}

/** Downloads the live set as <name>.attributes.json. */
export async function ExportAttributes(context)
{
    const name = await askName(WORDS.exportHeading, WORDS.export, config.defaultName);
    if (name === null)
    {
        return;
    }
    const fileName = AttributesFileName(name);
    download(AttributesDocument(context.read()), fileName);
    say(WORDS.exported, { [TOKENS.fileName]: fileName });
}

function presetChoices(presets)
{
    return presets.map(preset => (
        {
            value: preset.slug,
            label: preset.name,
        }
    ));
}

async function askPreset(presets)
{
    const { value, formData } = await ShowDialog(RenderDialog([
        RenderHeading(text(WORDS.loadHeading)),
        RenderNote(text(WORDS.loadNote)),
        RenderSelectField({
            name: FIELDS.preset,
            label: text(WORDS.presetLabel),
            options: presetChoices(presets),
        }),
        buttons(WORDS.load),
    ]));
    return value === DialogValues.create
        ? String(formData.get(FIELDS.preset))
        : null;
}

function accept(context, document, name)
{
    const read = ReadAttributesDocument(document);
    if (read.problem)
    {
        say(WORDS.loadFailed, { [TOKENS.message]: problemText(read) });
        return;
    }
    context.apply(read.data);
    say(WORDS.loaded, { [TOKENS.name]: name });
}

/** Picks a saved set from the game's folder and applies it as one undo step. */
export async function LoadAttributes(context)
{
    try
    {
        const { presets, skipped } = await readReply(await fetch(ENDPOINT));
        if (skipped.length > NONE)
        {
            say(WORDS.skipped, { [TOKENS.count]: skipped.length });
        }
        if (presets.length === NONE)
        {
            say(WORDS.noPresets);
            return;
        }
        const slug = await askPreset(presets);
        if (slug === null)
        {
            return;
        }
        const query = new URLSearchParams({ slug });
        const { document } = await readReply(await fetch(ENDPOINT + config.queryPrefix + query));
        accept(context, document, slug);
    }
    catch (error)
    {
        say(WORDS.loadFailed, { [TOKENS.message]: error.message });
    }
}

async function importFile(context, file)
{
    let parsed;
    try
    {
        parsed = JSON.parse(await file.text());
    }
    catch (error)
    {
        say(WORDS.badJson, { [TOKENS.message]: error.message });
        return;
    }
    const read = ReadAttributesDocument(parsed);
    if (read.problem)
    {
        say(WORDS.importFailed, { [TOKENS.message]: problemText(read) });
        return;
    }
    context.apply(read.data);
    say(WORDS.imported, { [TOKENS.name]: file.name });
}

/** Opens a file picker and applies a chosen .attributes.json as one undo step. */
export function ImportAttributes(context)
{
    const input = Render({
        tag: DomTag.Input,
        type: InputType.file,
        accept: FILE.accept,
    });
    input.addEventListener(DomEvent.Change, () =>
    {
        const [file] = input.files;
        if (file)
        {
            importFile(context, file);
        }
    });
    input.click();
}

const ACTIONS = {
    SaveAs: SaveAttributesAs,
    Load: LoadAttributes,
    Import: ImportAttributes,
    Export: ExportAttributes,
};

/** The four actions as methods, for the File > Import / export dialog's row. */
export function AttributeTransferActions(context)
{
    return Object.fromEntries(Object.entries(ACTIONS).map(([name, run]) => (
        [name, () => run(context)]
    )));
}

/** The toolbar menu's entries for the four actions. */
export function AttributeTransferMenuEntries(context)
{
    return config.menu.map(item => (
        {
            label: SystemsText(item.text),
            run: () => ACTIONS[item.action](context),
        }
    ));
}
