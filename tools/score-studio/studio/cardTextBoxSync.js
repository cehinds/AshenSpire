// Keeps the rules text box settings the card faces read in step with the Card text box section
// as it edits them, then draws the gallery and the inspector again.
import config from './cardTextBoxSync.json' with { type: 'json' };
import { SetRulesTextBoxPreview } from '../engineAdapter.js';
import { RedrawGallery } from './workspace/gallery/galleryGrid.js';
import { RedrawInspector } from './workspace/inspector/inspectorRedraw.js';

function textBoxIn(files)
{
    const found = files.find((file) => file.path === config.file);
    if (!found)
    {
        return undefined;
    }
    try
    {
        return config.path.reduce((node, key) => node?.[key], JSON.parse(found.text));
    }
    catch
    {
        return undefined;
    }
}

function onContentSync(event)
{
    const textBox = textBoxIn(event?.detail?.files ?? []);
    if (!textBox)
    {
        return;
    }
    SetRulesTextBoxPreview(textBox);
    RedrawGallery();
    RedrawInspector();
}

/** Starts following the text box settings; later calls do nothing. */
export function InstallCardTextBoxSync()
{
    window.removeEventListener(config.syncEvent, onContentSync);
    window.addEventListener(config.syncEvent, onContentSync);
}
