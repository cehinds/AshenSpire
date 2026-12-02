// The Score Studio "Game rules" tab: pick a section, edit entries, then Save, Revert or Check.
// Every word, class name, route and size comes from the JSON files contentConfig.js loads.
import { Toast } from '../studio/toast.js';
import { RegisterComponentActions, RefreshComponentActions } from '../studio/componentActions.js';
import { FillTemplate } from '../../../src/model/textTemplate.js';
import { CheckOutput } from './checkOutput.js';
import { AdoptDrafts } from './adoptDrafts.js';
import { AskConflictChoice } from './conflictDialog.js';
import { OpenContentApi } from './offlineContentApi.js';
import { LoadContentConfig } from './contentConfig.js';
import { ContentSection } from './contentSection.js';
import { ContentStore } from './contentStore.js';
import { El, TextInput } from './dom.js';
import { EditorToolbar } from './editorToolbar.js';
import { CreateFieldRenderers } from './fieldRenderers.js';
import { ExpandFileSections } from './fileSections.js';
import { KitText } from './formKit/fieldChecks.js';
import { FieldProblems } from './formKit/fieldProblems.js';
import './formKit/featureLinkCheck.js';
import './formKit/saveUpgradesCheck.js';
import './formKit/suiteRulesCheck.js';
import { ImpactPanel } from './impactPanel.js';
import { LatestLoad } from './latestLoad.js';
import { ShipPanel } from './shipPanel.js';
import { WhereUsedPanel } from './whereUsedPanel.js';
import { Splitter } from './splitter.js';
import { StanceRulesSection } from './stanceRulesSection.js';
import { CustomTagsSection } from './customTagsSection.js';
import { WordingSection } from './wordingSection.js';
import {
    SCORING_FILE_PATH,
    SCORING_FILE_SAVED_EVENT,
} from '../studio/scoringFileEvent.js';

const OPENED_FLAG = 'contentEditorOpened';
const LISTBOX_ROLE = 'listbox';
const STYLESHEET_REL = 'stylesheet';
// This class cannot come from config: the config itself may be what failed to load.
const OPEN_ERROR_CLASS = 'ce-open-error';
const SHOWN_PANEL_CLASS = 'is-active';
const FOLDER_SEPARATOR = '/';
// A section's `kind` picks its class; a section without one is a JSON field form.
const SECTION_KINDS = {
    stanceRules: StanceRulesSection,
    customTags: CustomTagsSection,
    wording: WordingSection,
};

let openEditor = null;
let openingEditor = null;

function loadStylesheet(href)
{
    const link = El('link', {
        attributes: {
            rel: STYLESHEET_REL,
            href,
        },
    });
    document.head.append(link);
}

// The section named in the page address, else the first one, so a link can open a section.
function initialSectionId(config)
{
    const wanted = new URLSearchParams(window.location.search).get(config.ui.sectionParam);
    const known = config.sections.some((section) => section.id === wanted);
    return known
        ? wanted
        : config.sections[0].id;
}

function showOpenError(panel, error)
{
    panel.replaceChildren(El('p', { className: OPEN_ERROR_CLASS, text: error.message }));
}

class ContentEditor
{
    constructor(panel, config)
    {
        this.config = config;
        this.panel = panel;
        RegisterComponentActions(SHOWN_PANEL_CLASS, () => this.ComponentActions());
        this.ui = config.ui;
        this.classes = config.ui.classes;
        this.text = config.ui.text;
        this.sections = new Map();
        this.renderers = CreateFieldRenderers(this.ui);
        this.problems = new FieldProblems(() => this.current?.ShowProblems());
        const api = config.contentApi;
        this.store = new ContentStore(
            api,
            this.ui.sizes.jsonIndent,
            () => this.ShowDirty(),
        );
        this.toolbar = new EditorToolbar({
            ui: this.ui,
            sections: config.sections,
            onSection: (sectionId) => this.ShowSection(sectionId),
            onAction: (action) => this[action](),
        });
        this.checkOutput = new CheckOutput(this.ui);
        this.shipPanel = this.CreateShipPanel(config, api);
        this.toolbar.element.append(this.shipPanel.toggle);
        this.toolbar.AddOverflow([this.shipPanel.toggle]);
        this.impact = new ImpactPanel({
            store: this.store,
            config: config.impact,
            folderUrl: config.folderUrl,
        });
        this.BuildPanes();
        panel.append(this.Layout());
        window.addEventListener('beforeunload', (event) => this.WarnUnsaved(event));
    }

    CreateShipPanel(config, api)
    {
        const disabledWhileShipping = config.ship.disabledWhileShipping;
        return new ShipPanel({
            shipUi: config.ship,
            checkLines: this.ui.checkLines,
            api,
            unsavedFiles: () => this.store.DirtyPaths().map(ContentStore.ShortName),
            onBusy: (isBusy) => this.toolbar.SetDisabled(disabledWhileShipping, isBusy),
        });
    }

    // Files drafted offline are loaded and marked changed, so Save writes them to the game.
    async AdoptDrafts(drafts)
    {
        if (!drafts || this.store.api.isOffline)
        {
            return;
        }
        await AdoptDrafts({
            store: this.store,
            paths: drafts.Paths(),
            onSkipped: (path, error, isMissing) => this.SetStatus(
                isMissing
                    ? FillTemplate(this.text.draftMissing, { path })
                    : error.message,
                true,
            ),
        });
    }

    BuildPanes()
    {
        const classes = this.classes;
        const filter = (text) => this.current?.Filter(text);
        this.search = TextInput(
            '',
            filter,
            { className: classes.search },
        );
        this.search.placeholder = this.text.search;
        const form = El('div', { className: classes.form });
        const whereUsed = new WhereUsedPanel({
            api: this.store.api,
            settings: this.config.whereUsed.panel,
            canOpen: (use) => Boolean(this.SectionOfFile(use.file)),
            onOpen: (use) => this.OpenUse(use),
        });
        const formRowChildren = [
            form,
            whereUsed.element,
        ];
        const formRow = El(
            'div',
            { className: this.config.whereUsed.panel.classes.formRow },
            formRowChildren,
        );
        const scrollerChildren = [
            this.shipPanel.element,
            this.impact.element,
            this.checkOutput.element,
            formRow,
        ];
        this.panes = {
            list: El('div', {
                className: classes.list,
                attributes: {
                    role: LISTBOX_ROLE,
                },
            }),
            newBar: El('div', { className: classes.newBar }),
            form,
            scroller: El(
                'div',
                { className: classes.formPane },
                scrollerChildren,
            ),
            suggestions: El('div', {
                attributes: {
                    hidden: '',
                },
            }),
            latestLoad: new LatestLoad(),
            whereUsed,
        };
    }

    Layout()
    {
        const listPane = El(
            'div',
            { className: this.classes.listPane },
            [
                this.panes.newBar,
                this.panes.list,
            ],
        );
        const body = El(
            'div',
            { className: this.classes.body },
            [
                listPane,
                new Splitter(
                    listPane,
                    this.ui,
                    this.config.layout,
                ).element,
                this.panes.scroller,
            ],
        );
        this.toolbar.sectionSelect.after(this.search);
        return El(
            'div',
            { className: this.classes.root },
            [
                this.toolbar.element,
                body,
                this.panes.suggestions,
            ],
        );
    }

    SetStatus(text, isError = false)
    {
        this.toolbar.SetStatus(text, isError);
    }

    async Run(task)
    {
        try
        {
            await task();
        }
        catch (error)
        {
            this.SetStatus(error.message, true);
            Toast(error.message, 'error');
        }
    }

    ShortNames(paths)
    {
        return paths.map((path) => ContentStore.ShortName(path)).join(this.text.listSeparator);
    }

    FilesMessage(
        template,
        emptyText,
        paths,
    )
    {
        return paths.length
            ? FillTemplate(template, { files: this.ShortNames(paths) })
            : emptyText;
    }

    ShowDirty()
    {
        this.toolbar.ShowUnsaved(this.ShortNames(this.store.DirtyPaths()));
        this.impact.Schedule();
        RefreshComponentActions();
    }

    ComponentActions()
    {
        if (!this.panel.isConnected || this.panel.closest('[hidden]')
            || !this.panel.classList.contains(SHOWN_PANEL_CLASS))
        {
            return null;
        }
        const section = this.current;
        const entry = section?.selected;
        const templates = section?.templates;
        const canCreate = Boolean(templates?.templates);
        return {
            label: entry?.Label() ?? section?.config.label,
            new: { enabled: canCreate, run: () => templates.picker.Open() },
            save: { enabled: Boolean(entry && this.store.File(entry.file).dirty),
                run: () => this.SaveEntry(entry) },
            saveAs: { enabled: Boolean(canCreate && entry), run: () =>
            {
                const value = structuredClone(entry.Read());
                templates.picker.Open((template, id) => templates.Create(template, id, value));
            } },
        };
    }

    SaveEntry(entry)
    {
        if (this.HeldByProblems())
        {
            return Promise.resolve();
        }
        return this.Run(async () =>
        {
            const result = await this.store.File(entry.file).SaveSnapshot(entry.SavedRoot);
            const message = result.refused || result.rebuildError || this.FilesMessage(
                this.text.saved, this.text.nothingToSave, result.saved ? [entry.file] : [],
            );
            this.SetStatus(message, Boolean(result.refused || result.rebuildError));
            Toast(message, result.refused || result.rebuildError ? 'error' : 'success');
            this.AnnounceScoringSave(result.saved ? [entry.file] : []);
            RefreshComponentActions();
        });
    }

    WarnUnsaved(event)
    {
        if (this.store.DirtyPaths().length > 0)
        {
            event.preventDefault();
        }
    }

    // Where New finds its templates, and the file name ending a new folder entry gets.
    TemplateSource()
    {
        return {
            ...this.config.templates,
            extension: this.config.api.listExtension,
        };
    }

    SectionConfig(sectionId)
    {
        return this.config.sections.find((candidate) => candidate.id === sectionId);
    }

    SectionFor(sectionId)
    {
        if (!this.sections.has(sectionId))
        {
            const sectionConfig = this.SectionConfig(sectionId);
            const SectionType = SECTION_KINDS[sectionConfig.kind] ?? ContentSection;
            const section = new SectionType({
                config: sectionConfig,
                fieldSets: this.config.fieldSets,
                store: this.store,
                panes: this.panes,
                ui: this.ui,
                renderers: this.renderers,
                templateSource: this.TemplateSource(),
                whereUsed: this.config.whereUsed.panel,
                setStatus: (text, isError) => this.SetStatus(text, isError),
                problems: this.problems,
                sections: this.config.sections,
            });
            this.sections.set(sectionId, section);
        }
        return this.sections.get(sectionId);
    }

    // The section that edits `file`, by its file or the folder holding it.
    SectionOfFile(file)
    {
        const folder = file.slice(0, file.lastIndexOf(FOLDER_SEPARATOR));
        return this.config.sections.find((section) =>
        {
            return section.file === file || section.folder === folder;
        });
    }

    async OpenUse(use)
    {
        const section = this.SectionOfFile(use.file);
        await this.ShowSection(section.id);
        this.SectionFor(section.id).SelectKey(use.key);
    }

    ShowSection(sectionId)
    {
        this.current?.Leave();
        this.current = this.SectionFor(sectionId);
        // The last section's New row would add to that section, so it goes until this one loads.
        this.panes.newBar.replaceChildren();
        this.toolbar.ShowSection(sectionId);
        this.search.value = this.current.filterText;
        return this.Run(async () =>
        {
            this.SetStatus(this.text.loading);
            await this.current.Open();
            RefreshComponentActions();
            this.SetStatus('');
        });
    }

    /** Rereads open files a build may have rewritten, then redraws the section if any changed. */
    async ReloadFromDisk()
    {
        const changed = await this.store.ReloadClean();
        if (changed.length > 0)
        {
            await this.current.Open();
        }
    }

    ScheduleReload()
    {
        clearTimeout(this.reloadTimer);
        this.reloadTimer = setTimeout(() =>
        {
            this.Run(() => this.ReloadFromDisk());
        }, this.ui.timing.reloadAfterSaveMs);
    }

    // While any field shows a problem, Save says how many and writes nothing.
    HeldByProblems()
    {
        const count = this.problems.Count();
        if (count > 0)
        {
            const message = KitText(
                this.ui.formKit,
                'saveHeld',
                { count },
            );
            this.SetStatus(message, true);
            Toast(message, 'error');
        }
        return count > 0;
    }

    Save()
    {
        if (this.HeldByProblems())
        {
            return Promise.resolve();
        }
        return this.Run(async () =>
        {
            this.toolbar.SetDisabled(this.ui.disabledDuringSave, true);
            try
            {
                await this.SaveAndReport();
            }
            finally
            {
                this.toolbar.SetDisabled(this.ui.disabledDuringSave, false);
            }
        });
    }

    async SaveAndReport()
    {
        const { saved, refused, rebuildErrors } = await this.store.SaveAll();
        if (refused.length > 0)
        {
            await this.current.Open();
            const message = refused.join(this.text.messageSeparator);
            this.SetStatus(message, true);
            Toast(message, 'error');
            return;
        }
        const message = this.FilesMessage(
            this.text.saved,
            this.text.nothingToSave,
            saved,
        );
        this.SetStatus(message);
        Toast(message, 'success');
        this.AnnounceScoringSave(saved);
        if (rebuildErrors.length > 0)
        {
            const message = rebuildErrors.join(this.text.messageSeparator);
            this.SetStatus(message, true);
            Toast(message, 'error');
        }
        this.ScheduleReload();
        this.shipPanel.Refresh();
        await this.panes.whereUsed.Refresh();
    }

    // The Weights draft learns the saved cost switches without a reload.
    AnnounceScoringSave(saved)
    {
        if (!saved.includes(SCORING_FILE_PATH))
        {
            return;
        }
        document.dispatchEvent(new CustomEvent(SCORING_FILE_SAVED_EVENT, {
            detail: this.store.Root(SCORING_FILE_PATH),
        }));
    }

    Revert()
    {
        return this.Run(async () =>
        {
            const reverted = await this.store.RevertAll();
            this.problems.ClearAll();
            await this.current.Open();
            const { reverted: template, nothingToRevert } = this.text;
            this.SetStatus(this.FilesMessage(
                template,
                nothingToRevert,
                reverted,
            ));
        });
    }

    Check()
    {
        return this.Run(async () =>
        {
            this.toolbar.SetDisabled(this.ui.disabledDuringCheck, true);
            this.SetStatus(this.text.checking);
            try
            {
                const result = await this.store.api.RunCheck();
                this.checkOutput.Show(result);
                const message = result.ok
                    ? this.text.passed
                    : this.text.failed;
                this.SetStatus(message, !result.ok);
                await this.ReloadFromDisk();
            }
            finally
            {
                this.toolbar.SetDisabled(this.ui.disabledDuringCheck, false);
            }
        });
    }
}

/** Builds the Game rules tab the first time it is shown; a failed open retries next time. */
export async function OpenContentEditor(
    panel,
    drafts = null,
    layout = null,
)
{
    if (panel.dataset[OPENED_FLAG])
    {
        await openingEditor;
        return;
    }
    panel.dataset[OPENED_FLAG] = String(true);
    openingEditor = openEditorFor(
        panel,
        drafts,
        layout,
    );
    await openingEditor;
}

async function openEditorFor(
    panel,
    drafts,
    layout,
)
{
    try
    {
        const config = await LoadContentConfig();
        const listing = await OpenContentApi(
            config.api,
            drafts,
            path => AskConflictChoice(config.ui, path),
        );
        config.contentApi = listing;
        config.layout = layout;
        config.sections = await ExpandFileSections(
            config.sections,
            (folder) => listing.ListFolder(folder),
        );
        loadStylesheet(new URL(config.ui.stylesheet, config.folderUrl).href);
        loadStylesheet(new URL(config.ship.stylesheet, config.folderUrl).href);
        panel.replaceChildren();
        const editor = new ContentEditor(panel, config);
        await editor.AdoptDrafts(drafts);
        await editor.ShowSection(initialSectionId(config));
        openEditor = editor;
        editor.shipPanel.Resume();
    }
    catch (error)
    {
        openEditor = null;
        delete panel.dataset[OPENED_FLAG];
        showOpenError(panel, error);
    }
}

/** Opens the Game rules editor if needed, then shows one section; false if section is absent. */
export async function ShowContentSection(panel, sectionId)
{
    if (panel && !openingEditor)
    {
        await OpenContentEditor(panel);
    }
    await openingEditor;
    const known = openEditor?.config.sections.some(section => section.id === sectionId);
    if (!known)
    {
        return false;
    }
    await openEditor.ShowSection(sectionId);
    return true;
}

/** Saves the Game rules editor when its panel is showing; false leaves the key to the caller. */
export function SaveShownContentEditor(panel)
{
    const shown = panel?.classList.contains(SHOWN_PANEL_CLASS);
    if (!openEditor || !shown)
    {
        return false;
    }
    openEditor.Save();
    return true;
}
