import {
    DomAttr,
    DomEvent,
    DomTag,
} from '../../../studio/kit/dom.js';
import { El } from '../../dom.js';
import { StructureIssues } from './story.js';
import { Button, NumberText } from './ui.js';
import config from './story.json' with { type: 'json' };

const { words, classes } = config;

function field(label, input)
{
    const wrapper = El(DomTag.Label, classes.editField);
    wrapper.append(El(DomTag.Span, '', label), input);
    return wrapper;
}

function entry(tag, style, value, update)
{
    const input = El(tag, style);
    input.value = value;
    input.addEventListener(DomEvent.Input, () => update(input.value));
    return input;
}

function sceneNames(scenes)
{
    return scenes.map((scene, index) =>
        [NumberText(index), scene.title || scene.id].join(words.separator));
}

function picker(view, id, style, select)
{
    const control = El(DomTag.Select, style);
    const names = sceneNames(view.scenes);
    view.scenes.forEach((scene, index) =>
    {
        const option = El(DomTag.Option, '', names[index]);
        option.value = scene.id;
        control.append(option);
    });
    if (!view.scenes.some(scene => scene.id === id))
    {
        const label = [words.missing, id].join(words.separator);
        const option = El(DomTag.Option, '', label);
        option.value = id;
        control.append(option);
    }
    control.value = id;
    control.addEventListener(DomEvent.Change, () => select(control.value));
    return control;
}

function newScene(view, scene)
{
    const { scenes } = view;
    let count = scenes.length + 1;
    const ids = new Set(scenes.map(row => row.id));
    while (ids.has(words.newId + count))
    {
        count++;
    }
    const id = words.newId + count;
    const title = [words.newTitle, count].join(words.space);
    scenes.push({
        id,
        title,
        text: words.newText,
        choices: [],
    });
    scene.choices.push({ label: words.newChoice, to: id });
    view.commit();
    showScene(view, id);
    view.title.focus();
    view.title.select?.();
}

function sceneActions(view, scene)
{
    const { scenes } = view;
    const actions = El(DomTag.Div, classes.editBar);
    const create = Button(words.addScene, classes.newScene, () => newScene(view, scene));
    const first = scenes[0] === scene;
    const start = Button(first ? words.opening : words.makeStart, classes.makeStart, () =>
    {
        scenes.splice(scenes.indexOf(scene), 1);
        scenes.unshift(scene);
        view.commit();
        showScene(view, scene.id);
        view.select.focus();
    });
    start.disabled = first;
    actions.append(create, start);
    return actions;
}

function sceneReferences(view, scene)
{
    const { scenes } = view;
    const links = scenes.filter(other =>
        other !== scene && other.choices.some(choice => choice.to === scene.id));
    const box = El(DomTag.Div, classes.link);
    const remove = Button(words.deleteScene, classes.removeScene, () =>
    {
        scenes.splice(scenes.indexOf(scene), 1);
        view.commit();
        showScene(view, scenes[0].id);
        view.select.focus();
    });
    remove.disabled = scenes.length === 1 || Boolean(links.length);
    if (remove.disabled)
    {
        const reason = links.length ? words.removeLinks : words.singleScene;
        box.append(El(DomTag.Span, classes.caption, reason));
    }
    for (const other of links)
    {
        const text = [words.linkFrom, other.title || other.id].join(words.space);
        box.append(Button(text, classes.visit, () =>
        {
            showScene(view, other.id);
            view.select.focus();
        }));
    }
    box.append(remove);
    return box;
}

function choiceRow(view, scene, choice, index)
{
    const row = El(DomTag.Div, classes.choice);
    const label = [words.choice, index + 1].join(words.space);
    const text = entry(DomTag.Input, classes.label, choice.label, value =>
    {
        choice.label = value;
        view.commit();
    });
    const target = picker(view, choice.to, classes.target, value =>
    {
        choice.to = value;
        visit.disabled = false;
        view.commit();
    });
    const visit = Button(words.go, classes.visit, () =>
    {
        showScene(view, choice.to);
        view.select.focus();
    });
    visit.disabled = !view.scenes.some(other => other.id === choice.to);
    const remove = Button(words.removeChoice, classes.remove, () =>
    {
        scene.choices.splice(index, 1);
        view.commit();
        showScene(view, scene.id);
        view.add.focus();
    });
    remove.setAttribute(DomAttr.ariaLabel, [words.removeChoice, index + 1].join(words.space));
    const actions = El(DomTag.Div, classes.editBar);
    actions.append(visit, remove);
    row.append(field(label, text), field(words.choiceTarget, target), actions);
    view.labels.push(text);
    return row;
}

function sceneChoices(view, scene)
{
    const list = El(DomTag.Div, classes.choices);
    if (!scene.choices.length)
    {
        list.append(El(DomTag.Span, classes.empty, words.isEnding));
    }
    scene.choices.forEach((choice, index) => list.append(choiceRow(view, scene, choice, index)));
    view.add = Button(words.addChoice, classes.add, () =>
    {
        const other = view.scenes.find(row => row !== scene) ?? scene;
        scene.choices.push({ label: words.newChoice, to: other.id });
        view.commit();
        showScene(view, scene.id);
        view.labels.at(-1).focus();
        view.labels.at(-1).select?.();
    });
    list.append(view.add);
    return list;
}

function showScene(view, id)
{
    const { scenes, host } = view;
    const scene = scenes.find(row => row.id === id);
    view.labels = [];
    view.select = picker(view, id, classes.picker, key =>
    {
        showScene(view, key);
        view.select.focus();
    });
    view.title = entry(DomTag.Input, classes.title, scene.title, value =>
    {
        scene.title = value;
        const name = sceneNames(scenes)[scenes.indexOf(scene)];
        for (const option of host.querySelectorAll(DomTag.Option))
        {
            if (option.value === id)
            {
                option.textContent = name;
            }
        }
        view.commit();
    });
    const passage = entry(DomTag.TextArea, classes.text, scene.text, value =>
    {
        scene.text = value;
        view.commit();
    });
    host.replaceChildren(
        field(words.select, view.select),
        sceneActions(view, scene),
        field(words.labelTitle, view.title),
        field(words.passage, passage),
        sceneChoices(view, scene),
        sceneReferences(view, scene),
    );
}

export function EditScenes({ root, value, change, target })
{
    if (StructureIssues(value).length)
    {
        root.textContent = words.repair;
        return;
    }
    const scenes = structuredClone(value);
    const host = El(DomTag.Div, classes.editor);
    const view = {
        host,
        scenes,
        commit: () => change(structuredClone(scenes)),
    };
    root.replaceChildren(host);
    const selected = scenes.find(scene => scene.id === target);
    showScene(view, (selected ?? scenes[0]).id);
    if (selected)
    {
        // Allow the host to attach the control before moving focus.
        queueMicrotask(() => view.title.focus());
    }
    return () => host.remove();
}
