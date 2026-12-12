// The style rules that show or hide the parts of a card face, one set per view.
// Headless: config in, CSS text out. The module that writes it into the page is
// src/ui/components/cardViews.js. Every piece of syntax is config.syntax.
import { FillTemplate } from './textTemplate.js';

const NO_WIDTH = 0;

// A comma inside brackets, as in :not(a, b), does not end a selector.
function selectorList(text, syntax)
{
    const found = [];
    let depth = NO_WIDTH;
    let start = NO_WIDTH;
    [...text].forEach((character, index) =>
    {
        if (syntax.openers.includes(character))
        {
            depth += 1;
        }
        if (syntax.closers.includes(character))
        {
            depth -= 1;
        }
        if (character === syntax.selectorSeparator && depth === NO_WIDTH)
        {
            found.push(text.slice(start, index));
            start = index + 1;
        }
    });
    found.push(text.slice(start));
    return found.map((selector) => selector.trim()).filter(Boolean);
}

/** The selectors a card view part names, its own or its text section's. */
export function PartSelectors(part, sections, syntax)
{
    const section = sections.find((candidate) => candidate.id === part.section);
    const text = part.selector ?? section?.selector ?? '';
    return selectorList(text, syntax);
}

function attributeSelector(config, attribute, value)
{
    return FillTemplate(
        config.syntax.attribute,
        {
            name: attribute,
            value,
        },
    );
}

function stateOf(view, partId, config)
{
    const { show, hide } = config.states;
    const own = view.parts?.[partId];
    if (own === show || own === hide)
    {
        return own;
    }
    const fallback = config.defaults.parts?.[partId];
    return fallback === hide
        ? hide
        : show;
}

function minWidthOf(view, partId, config)
{
    const stored = view.minWidthPx?.[partId];
    const own = Number(stored);
    const hasOwn = stored !== undefined && stored !== '' && Number.isFinite(own);
    if (hasOwn)
    {
        return own;
    }
    const fallback = Number(config.defaults.minWidthPx?.[partId]);
    return Number.isFinite(fallback)
        ? fallback
        : NO_WIDTH;
}

function levelSiblings(view, config)
{
    return config.views.filter((other) => other.mount === view.mount
        && other.level
        && other !== view);
}

function notLevel(other, config)
{
    return FillTemplate(
        config.syntax.notOne,
        { selector: attributeSelector(config, config.levelAttribute, other.level) },
    );
}

function viewScope(view, config)
{
    const mount = attributeSelector(config, config.mountAttribute, view.mount);
    const own = view.level
        ? attributeSelector(config, config.levelAttribute, view.level)
        : '';
    const excluded = view.level
        ? []
        : levelSiblings(view, config).map((other) => notLevel(other, config));
    return `${mount}${config.syntax.descendant}${config.cardSelector}${own}${excluded.join('')}`;
}

function defaultScope(config)
{
    const { syntax } = config;
    const mounts = [...new Set(config.views.map((view) => view.mount))]
        .map((mount) => FillTemplate(
            syntax.anyInside,
            { selector: attributeSelector(config, config.mountAttribute, mount) },
        ));
    return mounts.length
        ? FillTemplate(
            syntax.untagged,
            {
                card: config.cardSelector,
                mounts: mounts.join(syntax.selectorJoin),
            },
        )
        : config.cardSelector;
}

function scopedSelector(scope, selectors, syntax)
{
    return selectors
        .map((selector) => `${scope}${syntax.descendant}${selector}`)
        .join(syntax.selectorJoin);
}

function hideRule(scope, selectors, config)
{
    return FillTemplate(
        config.syntax.rule,
        {
            selector: scopedSelector(scope, selectors, config.syntax),
            declaration: config.hideDeclaration,
        },
    );
}

function narrowRule(
    scope,
    selectors,
    minWidth,
    config,
)
{
    return FillTemplate(
        config.syntax.narrow,
        {
            query: FillTemplate(config.narrowQuery, { px: minWidth }),
            rule: hideRule(scope, selectors, config),
        },
    );
}

function ruleFor(
    scope,
    part,
    wanted,
    sections,
    config,
)
{
    const selectors = PartSelectors(part, sections, config.syntax);
    if (!selectors.length)
    {
        return null;
    }
    if (wanted.state === config.states.hide)
    {
        return hideRule(scope, selectors, config);
    }
    return wanted.minWidth > NO_WIDTH
        ? narrowRule(scope, selectors, wanted.minWidth, config)
        : null;
}

function rulesForScope(
    scope,
    view,
    sections,
    config,
)
{
    return config.parts
        .map((part) => ruleFor(
            scope,
            part,
            {
                state: stateOf(view, part.id, config),
                minWidth: minWidthOf(view, part.id, config),
            },
            sections,
            config,
        ))
        .filter(Boolean);
}

// A part that sets its own look (opacity, blend mode, stacking) gets one rule for every card; a
// part that sets none adds nothing, so the shipped config adds no rule.
function styleDeclarations(part, style)
{
    const found = [];
    if (Number.isFinite(part.opacity) && part.opacity !== style.opaque)
    {
        found.push(FillTemplate(style.declaration, { name: style.opacityName, value: part.opacity }));
    }
    if (part.blend && part.blend !== style.normalBlend)
    {
        found.push(FillTemplate(style.declaration, { name: style.blendName, value: part.blend }));
    }
    if (Number.isFinite(part.z))
    {
        found.push(FillTemplate(style.declaration, { name: style.zName, value: part.z }));
    }
    return found;
}

function styleRulesFor(part, sections, config)
{
    const { layerStyle, syntax } = config;
    const declarations = styleDeclarations(part, layerStyle);
    const selectors = PartSelectors(part, sections, syntax);
    if (!declarations.length || !selectors.length)
    {
        return [];
    }
    const planes = selectors.map((selector) => FillTemplate(
        layerStyle.planeSelector,
        { selector },
    ));
    return [selectors, planes].map((list) => FillTemplate(
        syntax.rule,
        {
            selector: scopedSelector(config.cardSelector, list, syntax),
            declaration: declarations.join(layerStyle.separator),
        },
    ));
}

/**
 * The rules for every view, and for cards drawn outside any view (they take the defaults).
 * A view whose parts all show, at any width, adds nothing, so the shipped config adds no rule.
 */
export function CardViewsCss(config, sections = [])
{
    const defaults = rulesForScope(
        defaultScope(config),
        {},
        sections,
        config,
    );
    const perView = config.views.flatMap((view) => rulesForScope(
        viewScope(view, config),
        view,
        sections,
        config,
    ));
    const styles = config.layerStyle
        ? config.parts.flatMap((part) => styleRulesFor(part, sections, config))
        : [];
    return [...defaults, ...perView, ...styles].join(config.syntax.ruleJoin);
}
