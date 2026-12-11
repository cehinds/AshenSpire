// The Features section of Game rules: one dense line per game feature with a switch on the right,
// and the start mode below. It edits the feature switches of the game file through the same
// store, save queue and check as every other section, so a switch is a draft like any rule edit.
import { StudioText } from '../studioText.js';
import { AskSwitchOff } from './featuresDialog.js';
import {
    ApplyModeSetting,
    ApplyStartMode,
    ApplySwitch,
    FeatureRows,
    FeaturesRegistry,
    HiddenSections,
    StartModeView,
    SwitchRequest,
    SyncSwitches,
} from './featuresModel.js';
import {
    SourceFiles,
    SourceOptions,
} from './formKit/optionSource.js';
import { El } from './dom.js';
import {
    DomEvent,
    DomTag,
} from '../studio/kit/dom.js';
import settings from './features.json' with { type: 'json' };

const { classes, text, dom } = settings;
let stylesheetAdded = false;

function addStylesheet()
{
    if (stylesheetAdded)
    {
        return;
    }
    stylesheetAdded = true;
    document.head.append(El(dom.link, {
        attributes: {
            [dom.rel]: dom.stylesheetRel,
            [dom.href]: String(new URL(settings.stylesheet, import.meta.url)),
        },
    }));
}

/**
 * The Game rules section ids the game file's switched-off features hide.
 * @param {object} store The editor's content store.
 * @param {object} sectionConfig The features section's config entry.
 * @returns {Promise<string[]>} The hidden section ids.
 */
export async function ReadHiddenSections(store, sectionConfig)
{
    const [raw, game] = await Promise.all([
        store.Load(sectionConfig.registryFile),
        store.Load(sectionConfig.file),
    ]);

    return HiddenSections(FeaturesRegistry(raw), game);
}

export class FeaturesSection
{
    // Takes the same options as ContentSection; the section config names the game file, the
    // registry file and where each fight setting reads its ids from.
    constructor({
        config,
        store,
        panes,
        ui,
        sections,
        onOpenSection,
        onSectionsHidden,
    })
    {
        this.section = config;
        this.store = store;
        this.panes = panes;
        this.ui = ui;
        this.sections = sections ?? [];
        this.onOpenSection = onOpenSection;
        this.onSectionsHidden = onSectionsHidden;
        this.selectedId = null;
        this.query = settings.dom.emptyText;
    }

    get config()
    {
        return this.section;
    }

    get filterText()
    {
        return this.query;
    }

    Open()
    {
        addStylesheet();

        return this.panes.latestLoad.Run(() => this.Load(), (loaded) => this.Show(loaded));
    }

    Load()
    {
        return Promise.all([
            this.store.Load(this.section.registryFile),
            this.store.Load(this.section.file),
            ...this.FightFiles().map((file) => this.store.Load(file)),
        ]);
    }

    FightFiles()
    {
        return Object.values(this.section.fightSources ?? {})
            .flatMap((source) => SourceFiles(source, this.sections));
    }

    Show([raw])
    {
        this.registry = FeaturesRegistry(raw);
        this.RenderAll();
    }

    Game()
    {
        return this.store.Root(this.section.file);
    }

    Rows()
    {
        const known = this.sections.map((section) => section.id);

        return FeatureRows(this.registry, this.Game(), known).filter((row) =>
        {
            return row.name.toLowerCase().includes(this.query);
        });
    }

    Filter(value)
    {
        this.query = value.trim().toLowerCase();
        this.RenderList();
    }

    ShowProblems()
    {
    }

    Leave()
    {
    }

    Select(id)
    {
        this.selectedId = id;
        this.RenderList();
    }

    SelectKey(id)
    {
        this.Select(id);
    }

    RenderAll()
    {
        this.RenderList();
        this.RenderForm();
    }

    SectionLabel(sectionId)
    {
        const section = this.sections.find((candidate) => candidate.id === sectionId);

        return section?.label ?? sectionId;
    }

    // The hover: the note, then what it needs, what needs it and the settings it opens.
    RowTitle(row)
    {
        const separator = StudioText(text.separator);
        const lines = [row.note];
        if (row.locked)
        {
            lines.push(StudioText(text.locked));
        }
        if (row.requireNames.length > 0)
        {
            lines.push(StudioText(text.needs, { names: row.requireNames.join(separator) }));
        }
        if (row.neededByNames.length > 0)
        {
            lines.push(StudioText(text.neededBy, { names: row.neededByNames.join(separator) }));
        }
        const names = row.sectionIds.map((sectionId) => this.SectionLabel(sectionId));
        lines.push(names.length > 0
            ? StudioText(text.sections, { names: names.join(separator) })
            : StudioText(text.noSections));
        if (!row.on)
        {
            lines.push(StudioText(text.offNote));
        }

        return lines.join(dom.lineBreak);
    }

    NameElement(row)
    {
        const hasSettings = row.sectionIds.length > 0;
        const linkClass = hasSettings
            ? classes.nameLink
            : dom.emptyText;
        const name = El(DomTag.Span, {
            className: [classes.name, linkClass].join(dom.space),
            text: row.name,
        });
        name.addEventListener(DomEvent.Click, () =>
        {
            this.Select(row.id);
            if (hasSettings)
            {
                this.onOpenSection?.(row.sectionIds[0]);
            }
        });

        return name;
    }

    ToggleElement(row)
    {
        const toggle = El(DomTag.Input, {
            className: classes.toggle,
            attributes: {
                [dom.type]: dom.checkbox,
                [dom.role]: dom.switchRole,
                [dom.ariaLabel]: row.name,
            },
        });
        toggle.checked = row.on;
        toggle.disabled = row.locked;
        toggle.addEventListener(DomEvent.Change, () => this.Switch(row.id, toggle.checked));

        return toggle;
    }

    RowElement(row)
    {
        const stateClasses = [
            classes.row,
            row.on ? dom.emptyText : classes.off,
            row.locked ? classes.locked : dom.emptyText,
            row.id === this.selectedId ? classes.selected : dom.emptyText,
        ];

        return El(
            DomTag.Div,
            {
                className: stateClasses.filter(Boolean).join(dom.space),
                title: this.RowTitle(row),
            },
            [this.NameElement(row), this.ToggleElement(row)],
        );
    }

    RenderList()
    {
        const list = El(
            DomTag.Div,
            { className: classes.list },
            this.Rows().map((row) => this.RowElement(row)),
        );
        this.panes.list.replaceChildren(list);
    }

    async Switch(featureId, enabled)
    {
        const request = SwitchRequest(this.registry, this.Game(), featureId, enabled);
        if (request.needsConfirm && !await AskSwitchOff(settings, request))
        {
            this.RenderList();
            return;
        }
        this.Write(ApplySwitch(this.registry, this.Game(), featureId, enabled));
    }

    // Puts the switches of `next` on the parsed game file, then marks it changed like any edit.
    Write(next)
    {
        SyncSwitches(this.registry, this.Game(), next);
        this.store.MarkChanged(this.section.file);
        this.RenderAll();
        this.onSectionsHidden?.(HiddenSections(this.registry, this.Game()));
    }

    Line(label, control, hint)
    {
        return El(
            DomTag.Div,
            {
                className: classes.line,
                title: hint,
            },
            [
                El(DomTag.Span, {
                    className: classes.label,
                    text: label,
                }),
                control,
            ],
        );
    }

    ModeSelect(view)
    {
        const select = El(DomTag.Select, { className: classes.select });
        for (const mode of view.modes)
        {
            const option = El(DomTag.Option, { text: mode.name });
            option.value = mode.id;
            select.append(option);
        }
        select.value = view.modeId;
        select.addEventListener(DomEvent.Change, () =>
        {
            this.Write(ApplyStartMode(this.registry, this.Game(), select.value));
        });

        return select;
    }

    SettingInput(setting)
    {
        const listId = settings.datalistPrefix + setting.id;
        const input = El(DomTag.Input, {
            className: classes.input,
            attributes: {
                [dom.list]: listId,
                [dom.placeholder]: StudioText(text.empty),
            },
        });
        input.value = setting.value;
        input.addEventListener(DomEvent.Change, () =>
        {
            const value = input.value.trim();
            this.Write(ApplyModeSetting(this.registry, this.Game(), setting.id, value));
        });
        const datalist = El(DomTag.DataList, { attributes: { [dom.id]: listId } });
        datalist.append(...this.SettingOptions(setting.id).map((option) =>
        {
            const element = El(DomTag.Option);
            element.value = option;

            return element;
        }));

        return El(DomTag.Span, { className: classes.value }, [input, datalist]);
    }

    SettingOptions(settingId)
    {
        const source = this.section.fightSources?.[settingId];
        if (!source)
        {
            return [];
        }

        return SourceOptions(source, {
            store: this.store,
            sections: this.sections,
            entryValue: null,
        });
    }

    RenderForm()
    {
        const view = StartModeView(this.registry, this.Game());
        const fightHint = StudioText(text.fightHint);
        const settingLines = view.settings.map((setting) =>
        {
            return this.Line(setting.name, this.SettingInput(setting), fightHint);
        });
        this.panes.form.replaceChildren(El(
            DomTag.Div,
            { className: classes.form },
            [
                this.Line(StudioText(text.modeLabel), this.ModeSelect(view), StudioText(text.modeHint)),
                ...settingLines,
            ],
        ));
    }
}
