// Layout files in the browser: save JSON as a download, and ask for a file to read.
import { DomEvent } from '../../kit/dom.js';
import { LayoutConfig } from '../panels/panelsShared.js';

const { library } = LayoutConfig;

/** Offers the JSON as a file download under this name. */
export function DownloadLayoutJson(fileName, json)
{
    const text = JSON.stringify(json, null, library.jsonIndent);
    const blob = new Blob([text], { type: library.fileType });
    const link = document.createElement(library.downloadTag);
    link.href = URL.createObjectURL(blob);
    link.download = fileName;
    link.click();
    URL.revokeObjectURL(link.href);
}

function readChosenFile(input, resolve)
{
    const file = input.files?.[0];
    if (!file)
    {
        resolve(null);
        return;
    }
    file.text().then((text) => resolve({ name: file.name, text }));
}

/** Asks for a JSON file; resolves { name, text }, or null when none is chosen. */
export function PickLayoutFile()
{
    return new Promise((resolve) =>
    {
        const input = document.createElement(library.inputTag);
        input.type = library.inputType;
        input.accept = library.inputAccept;
        input.addEventListener(DomEvent.Change, () => readChosenFile(input, resolve));
        input.click();
    });
}
