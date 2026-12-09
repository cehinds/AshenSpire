// Custom Art Source bar: editable local path / URL field, file picker, drag-and-drop file
// upload, Ctrl+V clipboard image paste, and a searchable Recent Sources dropdown.
import artStudio from '../config/artStudio.json' with { type: 'json' };
import inspector from '../config/inspector.json' with { type: 'json' };
import { StudioText } from '../../../studioText.js';
import {
    DomEvent,
    DomTag,
    InputType,
    KeyName,
} from '../../kit/dom.js';
import { El } from '../kit/el.js';
import { ValuePicker } from '../kit/valuePicker.js';

const { studioSections } = inspector;
const { art } = studioSections;

const {
    canvas: cfg,
    classes,
    events,
    textKeys: Keys,
} = artStudio;

function readRecentSources()
{
    try
    {
        const raw = globalThis.localStorage?.getItem(cfg.recentSourcesKey);
        const parsed = raw ? JSON.parse(raw) : [];
        return Array.isArray(parsed)
            ? parsed.filter((entry) => typeof entry === artStudio.types.string && entry.trim())
            : [];
    }
    catch
    {
        return [];
    }
}

/** Saves a custom art source path/URL to the searchable recent-sources list in localStorage. */
export function RecordRecentArtSource(source)
{
    if (typeof source !== artStudio.types.string)
    {
        return;
    }
    const clean = source.trim();
    if (!clean)
    {
        return;
    }
    const next = [clean, ...readRecentSources().filter((entry) => entry !== clean)]
        .slice(cfg.zero, cfg.maxRecentSources);
    try
    {
        globalThis.localStorage?.setItem(cfg.recentSourcesKey, JSON.stringify(next));
    }
    catch
    {
        // Storage may be unavailable or full (e.g. very large data URLs); ignore safely.
    }
}

function readFileAsDataUrl(file)
{
    return new Promise((resolveRead, rejectRead) =>
    {
        const reader = new FileReader();
        reader.addEventListener(DomEvent.Load, () => resolveRead(reader.result));
        reader.addEventListener(DomEvent.Error, () => rejectRead(reader.error));
        reader.readAsDataURL(file);
    });
}

/** Uploads an image File to Score Studio's local custom-art folder (falling back to data URL). */
export async function UploadArtFile(file)
{
    const dataUrl = await readFileAsDataUrl(file);
    if (typeof dataUrl !== artStudio.types.string)
    {
        return null;
    }
    try
    {
        const response = await fetch(cfg.uploadEndpoint, {
            method: cfg.httpPost,
            headers: {
                [cfg.contentTypeHeader]: cfg.jsonContentType,
            },
            body: JSON.stringify({
                name: file.name || cfg.defaultUploadName,
                dataUrl,
            }),
        });
        const payload = await response.json();
        if (response.ok && payload?.ok && payload.path)
        {
            RecordRecentArtSource(payload.path);
            return payload.path;
        }
    }
    catch
    {
        // Offline or read-only server fallback: apply the image data URL directly.
    }
    RecordRecentArtSource(dataUrl);
    return dataUrl;
}

/** Extracts the first image File from a ClipboardEvent's clipboardData, if present. */
export function ClipboardImageFile(clipboardData)
{
    const items = [...(clipboardData?.items || [])];
    for (const item of items)
    {
        if (item.type?.startsWith(cfg.imageMimePrefix))
        {
            return item.getAsFile();
        }
    }
    const files = [...(clipboardData?.files || [])];
    return files.find((file) => file.type?.startsWith(cfg.imageMimePrefix)) || null;
}

/** Builds the editable Art Source bar (path/URL, File…, Recent ▾, dropzone, Ctrl+V paste). */
export function BuildArtSourceBar({
    currentSource,
    onApplySource,
    onUploadError,
})
{
    const bar = El(DomTag.Div, classes.sourceBar);
    const headRow = El(DomTag.Div, classes.layersHead);
    headRow.append(El(DomTag.Div, inspector.classes.sectionHead, StudioText(Keys.artSourceHead)));

    const recentBtn = El(
        DomTag.Button,
        inspector.classes.toolButton,
        StudioText(Keys.artSourceRecent),
    );
    recentBtn.type = InputType.button;
    recentBtn.addEventListener(DomEvent.Click, (event) =>
    {
        event.stopPropagation();
        const recents = readRecentSources();
        const choices = recents.length
            ? recents.map((entry) => ({ value: entry, label: entry }))
            : [{ value: null, label: StudioText(Keys.artSourceRecentEmpty), disabled: true }];
        ValuePicker(
            recentBtn,
            choices,
            currentSource || null,
            (value) =>
            {
                if (value)
                {
                    RecordRecentArtSource(value);
                    onApplySource(value);
                }
            },
            {
                searchable: true,
                searchPlaceholder: StudioText(Keys.artSourceRecentSearch),
            },
        );
    });

    const browseBtn = El(
        DomTag.Button,
        inspector.classes.toolButton,
        StudioText(Keys.artSourceBrowse),
    );
    browseBtn.type = InputType.button;
    const fileInput = El(DomTag.Input);
    fileInput.type = InputType.file;
    fileInput.accept = cfg.imageFileAccept;
    fileInput.hidden = true;

    async function handleFile(file)
    {
        if (!file)
        {
            return;
        }
        try
        {
            const saved = await UploadArtFile(file);
            if (saved)
            {
                onApplySource(saved);
            }
        }
        catch (error)
        {
            onUploadError?.(error);
        }
    }

    browseBtn.addEventListener(DomEvent.Click, () => fileInput.click());
    fileInput.addEventListener(DomEvent.Change, () =>
    {
        const file = fileInput.files?.[cfg.zero];
        fileInput.value = '';
        handleFile(file);
    });

    const actions = El(DomTag.Div, classes.sourceActions);
    actions.append(browseBtn, recentBtn);
    headRow.append(actions);

    const inputRow = El(DomTag.Div, classes.sourceInputRow);
    const input = El(DomTag.Input, classes.sourceInput);
    input.type = InputType.text;
    input.placeholder = StudioText(Keys.artSourcePlaceholder);
    input.value = currentSource || '';

    function commitInput()
    {
        const next = input.value.trim();
        if (!next)
        {
            onApplySource(null);
            return;
        }
        RecordRecentArtSource(next);
        onApplySource(next);
    }

    input.addEventListener(DomEvent.KeyDown, (event) =>
    {
        if (event.key === KeyName.Enter)
        {
            event.preventDefault();
            commitInput();
        }
    });
    input.addEventListener(events.paste, (event) =>
    {
        const imgFile = ClipboardImageFile(event.clipboardData);
        if (imgFile)
        {
            event.preventDefault();
            handleFile(imgFile);
        }
    });

    const applyBtn = El(
        DomTag.Button,
        inspector.classes.toolButton,
        StudioText(Keys.artSourceApply),
    );
    applyBtn.type = InputType.button;
    applyBtn.addEventListener(DomEvent.Click, commitInput);

    inputRow.append(input, applyBtn, fileInput);
    bar.append(headRow, inputRow);

    bar.addEventListener(DomEvent.DragOver, (event) =>
    {
        event.preventDefault();
        bar.classList.add(classes.sourceDropZone);
    });
    bar.addEventListener(DomEvent.DragLeave, () => bar.classList.remove(classes.sourceDropZone));
    bar.addEventListener(DomEvent.Drop, (event) =>
    {
        event.preventDefault();
        bar.classList.remove(classes.sourceDropZone);
        const imgFile = ClipboardImageFile(event.dataTransfer);
        if (imgFile)
        {
            handleFile(imgFile);
            return;
        }
        const droppedText = event.dataTransfer?.getData(cfg.dragTextMime)?.trim();
        if (droppedText)
        {
            RecordRecentArtSource(droppedText);
            onApplySource(droppedText);
        }
    });

    return bar;
}
