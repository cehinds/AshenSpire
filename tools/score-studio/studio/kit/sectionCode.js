// The </> code view for a Systems section. A section opts in by giving a header toggle
// (CodeToggleHtml) and a spec { read, apply }: read() is exactly the data the section edits, and
// apply(value) checks it and writes it, returning null on success or the error to show inline.
import config from './sectionCode.json' with { type: 'json' };
import { SystemsText } from './systemsText.js';
import {
    ButtonHtml,
    DivHtml,
    TextareaHtml,
} from './components/index.js';
import { DomEvent } from './dom.js';
import { BindAutoGrowTextarea } from './autoGrowTextarea.js';

const { classes, dataKeys, actions } = config;
const openSections = new Set();

function codeText(name, tokens = null)
{
    return SystemsText([config.textPath, config.textNames[name]].join(config.pathJoin), tokens);
}

function selectorOf(template, id)
{
    return template.replace(config.idToken, id);
}

/** The JSON text of a value, as the box shows it. */
export function JsonTextOf(value)
{
    return JSON.stringify(value, null, config.indent);
}

/** The parsed value of the box's text, or the message of the parse error. */
export function ParseJsonText(text)
{
    try
    {
        return {
            ok: true,
            value: JSON.parse(text),
        };
    }
    catch (error)
    {
        return {
            ok: false,
            message: codeText(config.textNames.badJson, { [config.detailToken]: error.message }),
        };
    }
}

function iconButtonHtml(sectionId, action, glyphName, tipName, className = null)
{
    return ButtonHtml({
        variant: config.iconVariant,
        className,
        label: codeText(glyphName),
        title: codeText(tipName),
        data: {
            [dataKeys.section]: sectionId,
            [dataKeys.action]: action,
        },
    });
}

/** The header icon that opens and closes the section's code view. */
export function CodeToggleHtml(sectionId)
{
    const names = config.textNames;
    return iconButtonHtml(
        sectionId,
        actions.toggle,
        names.toggleGlyph,
        names.toggleTip,
        classes.toggle,
    );
}

function panelHtml(sectionId, text)
{
    const names = config.textNames;
    return DivHtml({
        className: classes.panel,
        data: { [dataKeys.section]: sectionId },
        content: [
            TextareaHtml({
                className: classes.text,
                value: text,
            }),
            DivHtml({ className: classes.error }),
            DivHtml({
                className: classes.actions,
                content: [
                    iconButtonHtml(sectionId, actions.apply, names.applyGlyph, names.applyTip),
                    iconButtonHtml(sectionId, actions.cancel, names.cancelGlyph, names.cancelTip),
                ],
            }),
        ],
    });
}

function showError(panel, message)
{
    panel.querySelector(config.selectors.error).textContent = message ?? '';
}

// The section is marked closed before Apply, whose redraw then mounts fresh specs; only a panel
// that no redraw replaced is closed here, so stale specs are never remounted.
async function applyPanel(panel, spec, sectionId, close)
{
    const parsed = ParseJsonText(panel.querySelector(config.selectors.text).value);
    if (!parsed.ok)
    {
        showError(panel, parsed.message);
        return;
    }
    openSections.delete(sectionId);
    const message = await spec.apply(parsed.value);
    if (message)
    {
        openSections.add(sectionId);
        showError(panel, message);
        return;
    }
    if (panel.isConnected)
    {
        close();
    }
}

function openPanel(content, sectionId, spec, close)
{
    content.insertAdjacentHTML(config.insertPosition, panelHtml(sectionId, JsonTextOf(spec.read())));
    const panel = content.nextElementSibling;
    BindAutoGrowTextarea(panel.querySelector(config.selectors.text), config.maxHeightPx);
    panel.querySelector(config.selectors.apply).addEventListener(
        DomEvent.Click,
        () => applyPanel(panel, spec, sectionId, close),
    );
    panel.querySelector(config.selectors.cancel).addEventListener(DomEvent.Click, close);
}

function mountSection({
    root,
    sectionId,
    section,
    spec,
    remount,
})
{
    const toggle = root.querySelector(selectorOf(config.selectors.toggleOf, sectionId));
    const content = root.querySelector(section.content);
    root.querySelector(selectorOf(config.selectors.panelOf, sectionId))?.remove();
    if (!toggle || !content)
    {
        return;
    }
    const isOpen = openSections.has(sectionId);
    const close = () =>
    {
        openSections.delete(sectionId);
        remount();
    };
    content.classList.toggle(classes.hiddenContent, isOpen);
    toggle.classList.toggle(classes.toggleOn, isOpen);
    toggle.onclick = (event) =>
    {
        event.preventDefault();
        event.stopPropagation();
        if (isOpen)
        {
            close();
            return;
        }
        openSections.add(sectionId);
        remount();
    };
    if (isOpen)
    {
        openPanel(content, sectionId, spec, close);
    }
}

/**
 * Brings every opted-in section to its current state under `root`; call it after the sections
 * are drawn. specs: { id: { read, apply } } names the sections to mount; sections[id].content
 * is the selector of what that section's code view replaces.
 */
export function MountSectionCode({
    root,
    sections,
    specs,
})
{
    const remount = () => MountSectionCode({
        root,
        sections,
        specs,
    });
    Object.keys(specs).forEach(sectionId => mountSection({
        root,
        sectionId,
        section: sections[sectionId],
        spec: specs[sectionId],
        remount,
    }));
}
