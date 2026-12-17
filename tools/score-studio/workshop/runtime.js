// A run owns only the stages mounted for this snapshot. Changing scenes preserves progress.
import { DomTag } from '../studio/kit/dom.js';
import { Button, El } from './dom.js';
import config from './workshop.json' with { type: 'json' };

const { words, classes, attrs } = config;

function select(stages, index)
{
    stages.forEach(({ stage, button }, position) =>
    {
        stage.hidden = position !== index;
        button.setAttribute(attrs.pressed, String(position === index));
    });
}

export function Play(compiled, ui, preferred, inspect)
{
    const { canvas, scenes, readout } = ui;
    const observers = [];
    const cleanups = [];
    const stages = [];
    let disposed = false;
    const dispose = () =>
    {
        if (disposed)
        {
            return;
        }
        disposed = true;
        for (const cleanup of cleanups.reverse())
        {
            cleanup();
        }
    };
    const report = message =>
    {
        if (!disposed)
        {
            readout.textContent = message;
            observers.forEach(observer => observer(message));
        }
    };
    canvas.replaceChildren();
    scenes.replaceChildren();
    readout.textContent = '';
    if (!compiled.scenes.length)
    {
        canvas.append(El(DomTag.Paragraph, classes.empty, words.noPlay));
        return dispose;
    }
    const target = El(DomTag.Div, classes.canvas);
    canvas.append(target);
    const context = (root, settings) =>
        ({ root, report, ...structuredClone({ settings, modules: compiled.modules }) });
    try
    {
        for (const { module, settings } of compiled.entries)
        {
            if (module.observe)
            {
                const panel = El(DomTag.Section, classes.log);
                canvas.append(panel);
                observers.push(module.observe(context(panel, settings)));
            }
        }
        for (const { module, settings } of compiled.scenes)
        {
            const stage = El(DomTag.Div, classes.stage);
            const index = stages.length;
            const button = Button(module.manifest.label, classes.slide, () => select(stages, index));
            stages.push({ stage, button });
            scenes.append(button);
            target.append(stage);
            const scene = context(stage, settings);
            if (inspect)
            {
                scene.inspect = target => inspect(module.manifest.id, target);
            }
            const cleanup = module.mount(scene);
            if (cleanup)
            {
                cleanups.push(cleanup);
            }
        }
        const index = compiled.scenes.findIndex(row => row.module.manifest.id === preferred);
        select(stages, Math.max(0, index));
        report(words.ready);
        return dispose;
    }
    catch (error)
    {
        dispose();
        throw error;
    }
}
