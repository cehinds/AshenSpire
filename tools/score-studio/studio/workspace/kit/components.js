// The mockup's components as data: templates that extend a parent, the CSS they generate at
// runtime, the elements they build, and the stacking layers. The data is in config/*.json.
import kit from '../config/kit.json' with { type: 'json' };
import componentData from '../config/components.json' with { type: 'json' };
import layerData from '../config/layers.json' with { type: 'json' };
import { El } from './el.js';
import { KitFrame } from './kitHost.js';
import { DomTag } from '../../kit/dom.js';

const { components, icons } = componentData;
const { layers } = layerData;
const { css, activeClass, classSeparator } = kit;
const names = kit.componentNames;
const TEMPLATE_PARTS = [
    'css',
    'parts',
    'states',
    'behaviour',
];
const UPPER_CASE = /[A-Z]/g;
const DEFAULT_TAG = DomTag.Div;

function isNote(key)
{
    return key.startsWith(css.noteMark);
}

/** A child template laid over its parent: each part merges, the html classes join. */
export function MergeTemplates(parent, child)
{
    const merged = { ...parent, ...child };
    for (const part of TEMPLATE_PARTS)
    {
        merged[part] = { ...parent[part], ...child[part] };
    }
    const parentHtml = parent.html || {};
    const childHtml = child.html || {};
    const joinedClasses = [
        ...parentHtml.classes || [],
        ...childHtml.classes || [],
    ];
    merged.html = {
        ...parentHtml,
        ...childHtml,
        classes: [...new Set(joinedClasses)],
    };
    return merged;
}

/** The template for a component with its parents folded in, or null for an unknown name. */
export function ResolveComponent(name, source = components)
{
    const own = source[name];
    if (!own)
    {
        return null;
    }
    return own.extends
        ? MergeTemplates(ResolveComponent(own.extends, source), own)
        : MergeTemplates({}, own);
}

function dashed(property)
{
    return property.replace(UPPER_CASE, letter => css.wordPrefix + letter.toLowerCase());
}

function declaration([property, value])
{
    return dashed(property) + css.valueSeparator + value + css.declarationEnd;
}

function declarations(rules)
{
    return Object.entries(rules)
        .map(declaration)
        .join(css.declarationGap);
}

function selectorList(text)
{
    return text
        .split(css.listSeparator)
        .map(item => item.trim());
}

/** One CSS rule: the selector and its declarations, camelCase properties made dashed. */
export function CssBlock(selector, rules)
{
    return selector + css.open + declarations(rules) + css.close;
}

/** A state selector with each & replaced by the component's own selector. */
export function ExpandState(state, selector)
{
    return selectorList(state)
        .map(part => part.replaceAll(css.stateToken, selector))
        .join(css.selectorSeparator);
}

function partSelector(selector, part)
{
    return selectorList(selector)
        .map(item => item + css.partSeparator + part)
        .join(css.selectorSeparator);
}

/** The CSS for one component: its own rules, its parts, then its states. */
export function ComponentCss(name, source = components)
{
    const template = ResolveComponent(name, source);
    if (!template || !template.select)
    {
        return '';
    }
    const selector = template.select;
    const blocks = [CssBlock(selector, template.css)];
    for (const [part, rules] of Object.entries(template.parts))
    {
        blocks.push(CssBlock(partSelector(selector, part), rules));
    }
    for (const [state, rules] of Object.entries(template.states))
    {
        blocks.push(CssBlock(ExpandState(state, selector), rules));
    }
    return blocks.join(css.blockSeparator);
}

/** The CSS of every component, joined. */
export function ComponentsCss(source = components)
{
    return Object.keys(source)
        .filter(name => !isNote(name))
        .map(name => ComponentCss(name, source))
        .join(css.blockSeparator);
}

/** Sets each layer's z-index as a custom property on the frame. */
export function ApplyLayers(frame = KitFrame())
{
    for (const [key, value] of Object.entries(layers))
    {
        frame.style.setProperty(css.layerVariablePrefix + key, String(value));
    }
}

/** Writes the components CSS into one style element and sets the layers. */
export function ApplyComponents(frame = KitFrame())
{
    ApplyLayers(frame);
    let style = document.getElementById(css.styleId);
    if (!style)
    {
        style = document.createElement(DomTag.Style);
        style.id = css.styleId;
        document.head.append(style);
    }
    style.textContent = ComponentsCss();
}

/** A new element built from a component's html: tag, classes, icon and text. */
export function MakeComponent(name, active)
{
    const template = ResolveComponent(name);
    const classNames = active
        ? [...template.html.classes, activeClass]
        : template.html.classes;
    const element = El(template.html.tag || DEFAULT_TAG, classNames.join(classSeparator));
    if (template.html.icon)
    {
        element.innerHTML = icons[template.html.icon];
    }
    if (template.html.text)
    {
        element.textContent = template.html.text;
    }
    return element;
}

/** What a component does: its behaviour settings, folded through its parents. */
export function BehaviourOf(name)
{
    return ResolveComponent(name).behaviour;
}

/** Every ⋮ is the menuButton family; extra classes place it. */
export function MenuButton(classes)
{
    const button = MakeComponent(names.menuButton);
    if (classes)
    {
        button.classList.add(...classes.split(classSeparator));
    }
    return button;
}

/** How many pixels a pointer moves before a drag starts. */
export function DragStartPx()
{
    return BehaviourOf(names.draggable).startPx;
}

/** The component names that are not notes. */
export function ComponentNames()
{
    return Object.keys(components).filter(name => !isNote(name));
}
