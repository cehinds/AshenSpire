import { Compile, LoadPackages, ReadGameFile } from './projects.js';
import { LoadStyles, Parts } from './dom.js';
import { Play } from './runtime.js';
import config from './workshop.json' with { type: 'json' };

const ui = Parts();
let dispose;

async function openFile(file)
{
    if (!file)
    {
        return;
    }
    ui.load.disabled = true;
    try
    {
        const host = await LoadPackages();
        const project = await ReadGameFile(host, file);
        const compiled = Compile(host, project);
        if (!compiled.scenes.length)
        {
            throw new Error(config.words.noGame);
        }
        LoadStyles(host);
        const start = () =>
        {
            dispose?.();
            dispose = Play(compiled, ui);
        };
        start();
        ui.title.textContent = project.name;
        ui.error.textContent = '';
        ui.restart.disabled = false;
        ui.restart.onclick = start;
    }
    catch (error)
    {
        ui.error.textContent = error.message;
    }
    finally
    {
        ui.load.disabled = false;
        ui.file.value = '';
    }
}

ui.load.onclick = () => ui.file.click();
ui.file.onchange = () => openFile(ui.file.files[0]);
