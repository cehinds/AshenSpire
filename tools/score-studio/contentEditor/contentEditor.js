// The Score Studio "Game rules" tab: pick a section, edit entries, then Save, Revert or Check.
// Every word, class name, route and size comes from the JSON files contentConfig.js loads.
import { FillTemplate } from '../../../src/model/textTemplate.js';
import { CheckOutput } from './checkOutput.js';
import { AdoptDrafts } from './adoptDrafts.js';
import { AskConflictChoice } from './conflictDialog.js';
import { OpenContentApi } from './offlineContentApi.js';
import { LoadContentConfig } from './contentConfig.js';
import { ContentSection } from './contentSection.js';
import { ContentStore } from './contentStore.js';
import { BackfillRows } from './tagRowsBackfill.js';
import { El } from './dom.js';
import { EditorToolbar } from './editorToolbar.js';
import { CreateFieldRenderers } from './fieldRenderers.js';
import { ExpandFileSections } from './fileSections.js';
import { KitText } from './formKit/fieldChecks.js';
import { FieldProblems } from './formKit/fieldProblems.js';
import { FieldVisibility } from './fieldVisibility.js';
import './formKit/featureLinkCheck.js';
import './formKit/fightSetupCheck.js';
import './formKit/saveUpgradesCheck.js';
import './formKit/suiteRulesCheck.js';
import './formKit/hitReactionCheck.js';
import { ImpactPanel } from './impactPanel.js';
import { LatestLoad } from './latestLoad.js';
import { RulesSearchIndex } from './rulesSearchIndex.js';
import { StringLeavesText, WordingRowText } from './searchScoring.js';
import { ShipPanel } from './shipPanel.js';
import { WhereUsedPanel } from './whereUsedPanel.js';
import { StanceRulesSection } from './stanceRulesSection.js';
import { CustomTagsSection } from './customTagsSection.js';
import { WordingSection } from './wordingSection.js';
import { EnemiesSection } from './enemiesSection.js';
import {
    FeaturesSection,
    ReadHiddenSections,
} from './featuresSection.js';
import { SCORING_FILE_PATH, SCORING_FILE_SAVED_EVENT } from '../studio/scoringFileEvent.js';
import { DomTag, DomEvent } from '../studio/kit/dom.js';

const OPENED_FLAG = 'contentEditorOpened';
const LISTBOX_ROLE = 'listbox';
const STYLESHEET_REL = 'stylesheet';
// This class cannot come from config: the config itself may be what failed to load.
const OPEN_ERROR_CLASS = 'ce-open-error';
const FOLDER_SEPARATOR = '/';
const EMPTY_FILTER = '';
// A section's `kind` picks its class; a section without one is a JSON field form.
const SECTION_KINDS = {
    stanceRules: StanceRulesSection,
    customTags: CustomTagsSection,
    wording: WordingSection,
    enemies: EnemiesSection,
    features: FeaturesSection,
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
    panel.replaceChildren(El(
        DomTag.Paragraph,
        {
            className: OPEN_ERROR_CLASS,
            text: error.message,
        },
    ));
}

class ContentEditor
{
    constructor(panel, config)
    {
        this.config = config;
        this.ui = config.ui;
        this.classes = config.ui.classes;
        this.text = config.ui.text;
        this.sections = new Map();
        this.renderers = CreateFieldRenderers(this.ui);
        this.problems = new FieldProblems(() => this.current?.ShowProblems());
        this.visibility = new FieldVisibility(config.layout);
        const api = config.contentApi;
        this.store = new ContentStore(
            api,
            this.ui.sizes.jsonIndent,
            () => this.ShowDirty(),
            config.folderFilters,
            config.templates,
        );
        this.rulesIndex = new RulesSearchIndex({
            sections: config.sections,
            fieldSets: config.fieldSets,
            store: this.store,
        });
        this.toolbar = new EditorToolbar({
            ui: this.ui,
            sections: config.sections,
            onSection: (sectionId) => this.ShowSection(sectionId),
            onFilter: (text) => this.current?.Filter(text),
            getEntries: () => this.CurrentEntries(),
            onSelectEntry: (key) => this.SelectCurrentEntry(key),
            searchEverywhere: (query, excludeId) => this.SearchEverywhere(query, excludeId),
            onSelectGlobal: (sectionId, key) => this.OpenSectionEntry(sectionId, key),
            onAction: (action) => this[action](),
        });
        this.search = this.toolbar.sectionSearch.input;
        this.checkOutput = new CheckOutput(this.ui);
        this.shipPanel = this.CreateShipPanel(config, api);
        this.toolbar.element.append(this.shipPanel.toggle);
        this.toolbar.AddOverflow([this.shipPanel.toggle]);
        this.impact = new ImpactPanel({
            store: this.store,
            config: config.impact,
            folderUrl: config.folderUrl,
            onUpdate: () => this.SyncImpactVisibility(this.current?.config?.id),
        });
        this.BuildPanes();
        panel.append(this.Layout());
        window.addEventListener(DomEvent.BeforeUnload, (event) => this.WarnUnsaved(event));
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
            onSkipped: (path, error, isMissing) =>
                this.SetStatus(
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
        const form = El(DomTag.Div, { className: classes.form });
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
            DomTag.Div,
            { className: this.config.whereUsed.panel.classes.formRow },
            formRowChildren,
        );
        const scrollerChildren = [
            formRow,
        ];
        this.panes = {
            list: El(DomTag.Div, {
                className: classes.list,
                attributes: {
                    role: LISTBOX_ROLE,
                },
            }),
            newBar: El(DomTag.Div, { className: classes.newBar }),
            optionBar: El(DomTag.Div, { className: classes.optionBar }),
            form,
            formRow,
            scroller: El(
                DomTag.Div,
                { className: classes.formPane },
                scrollerChildren,
            ),
            suggestions: El(DomTag.Div, {
                attributes: {
                    hidden: '',
                },
            }),
            latestLoad: new LatestLoad(),
            whereUsed,
            headerHost: this.toolbar,
        };
    }

    Layout()
    {
        const listPane = El(
            DomTag.Div,
            { className: this.classes.listPane },
            [
                this.panes.newBar,
                this.panes.list,
            ],
        );
        const body = El(
            DomTag.Div,
            { className: this.classes.body },
            [
                this.shipPanel.element,
                this.impact.element,
                this.checkOutput.element,
                listPane,
                this.panes.scroller,
            ],
        );
        return El(
            DomTag.Div,
            { className: this.classes.root },
            [
                this.toolbar.element,
                this.panes.optionBar,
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

    SyncImpactVisibility(sectionId)
    {
        if (!this.impact)
        {
            return;
        }
        const hiddenSections = this.config.impact.hiddenSections || [];
        const hasActivity = this.impact.hasChanges || this.impact.hasError;
        const hidden = !hasActivity
            || (hiddenSections.includes(sectionId) && !this.impact.hasChanges);
        this.impact.element.hidden = hidden;
    }

    ShowDirty()
    {
        this.InvalidateSearch();
        this.toolbar.ShowUnsaved(this.ShortNames(this.store.DirtyPaths()));
        this.impact.Schedule();
        if (this.current?.config?.id)
        {
            this.SyncImpactVisibility(this.current.config.id);
        }
        this.EmitContentSync();
    }

    CanEmitEvents()
    {
        return typeof window !== 'undefined' && typeof CustomEvent !== 'undefined';
    }

    EmitSectionShown(sectionId)
    {
        if (!this.CanEmitEvents())
        {
            return;
        }
        const detail = { sectionId };
        window.dispatchEvent(new CustomEvent(this.ui.sectionEvent, { detail }));
    }

    EmitContentSync()
    {
        if (!this.CanEmitEvents())
        {
            return;
        }
        const files = this.store.LoadedFiles().map((file) => ({
            path: file.path,
            baseline: file.text ?? '',
            text: file.dirty
                ? file.codec.Format(file.text, file.value, file.indent)
                : (file.text ?? ''),
            dirty: Boolean(file.dirty),
            savedToDisk: !file.dirty,
        }));
        const eventName = this.ui.syncEvent || 'studio:game-content-sync';
        window.dispatchEvent(new CustomEvent(eventName, { detail: { files } }));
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

    // Sections owned by a feature that is off leave the picker and the all-rules search.
    HideSections(sectionIds)
    {
        const hidden = [...sectionIds, ...(this.ui.panelOnlySections ?? [])];
        this.toolbar.sectionSearch.SetHidden(hidden);
        this.rulesIndex.SetHidden(hidden);
    }

    async SyncHiddenSections()
    {
        const featuresConfig = this.config.sections.find((section) =>
        {
            return SECTION_KINDS[section.kind] === FeaturesSection;
        });
        if (featuresConfig)
        {
            this.HideSections(await ReadHiddenSections(this.store, featuresConfig));
        }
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
                onOpenSection: (targetSectionId, entryKey) =>
                {
                    return this.OpenSectionEntry(targetSectionId, entryKey);
                },
                problems: this.problems,
                onSectionsHidden: (ids) => this.HideSections(ids),
                sections: this.config.sections,
                visibility: this.visibility,
            });
            this.sections.set(sectionId, section);
        }
        return this.sections.get(sectionId);
    }

    async OpenSectionEntry(sectionId, entryKey)
    {
        await this.ShowSection(sectionId);
        if (!entryKey)
        {
            return;
        }
        // A filter left on the target section could hide the entry being opened.
        const section = this.SectionFor(sectionId);
        if (section.filterText)
        {
            section.Filter(EMPTY_FILTER);
            this.toolbar.ShowSection(sectionId);
        }
        section.SelectKey?.(entryKey);
    }

    async SearchEverywhere(query, excludeSectionId)
    {
        await this.rulesIndex.Build();
        return this.rulesIndex.Search(query, { excludeSectionId });
    }

    // Edits and saves change the text the all-rules search reads, so its cache is dropped.
    InvalidateSearch()
    {
        this.rulesIndex?.Invalidate();
        this.toolbar?.sectionSearch.ResetGlobal();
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

    CurrentEntries()
    {
        if (Array.isArray(this.current?.entries))
        {
            return this.current.entries.map((entry) => ({
                key: entry.key,
                label: typeof entry.Label === 'function'
                    ? entry.Label()
                    : (entry.label || entry.key),
                text: StringLeavesText(entry.Read?.()),
            }));
        }
        if (typeof this.current?.table?.Ids === 'function')
        {
            const { table } = this.current;
            return table.Ids().map((id) => ({
                key: id,
                label: id,
                text: WordingRowText(table, id),
            }));
        }
        return [];
    }

    SelectCurrentEntry(key)
    {
        if (typeof this.current?.SelectKey === 'function')
        {
            this.current.SelectKey(key);
            return;
        }
        if (typeof this.current?.Select === 'function')
        {
            this.current.Select(key);
        }
    }

    ShowSection(sectionId)
    {
        this.current?.Leave();
        // The picker and buttons return to the toolbar; a section with its own header takes them.
        this.toolbar.Detach();
        this.current = this.SectionFor(sectionId);
        // Return the shared formRow to the fallback scroller before switching sections.
        this.panes.formRow.hidden = false;
        if (this.panes.formRow.parentNode !== this.panes.scroller)
        {
            this.panes.scroller.append(this.panes.formRow);
        }
        // The last section's New row would add to that section, so it goes until this one loads.
        this.panes.newBar.replaceChildren();
        this.panes.optionBar.replaceChildren();
        this.SyncImpactVisibility(sectionId);
        this.toolbar.ShowSection(sectionId, this.current.filterText);
        this.EmitSectionShown(sectionId);
        return this.Run(async () =>
        {
            this.SetStatus(this.text.loading);
            await this.current.Open();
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
            this.SetStatus(refused.join(this.text.messageSeparator), true);
            return;
        }
        this.InvalidateSearch();
        this.SetStatus(this.FilesMessage(
            this.text.saved,
            this.text.nothingToSave,
            saved,
        ));
        this.SyncSectionsForFiles(saved);
        this.AnnounceScoringSave(saved);
        if (rebuildErrors.length > 0)
        {
            this.SetStatus(rebuildErrors.join(this.text.messageSeparator), true);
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

    SyncSectionsForFiles(paths)
    {
        for (const section of this.sections.values())
        {
            if (section.config?.file && paths.includes(section.config.file))
            {
                section.SyncRuntime?.();
            }
        }
    }

    Revert()
    {
        return this.Run(async () =>
        {
            const reverted = await this.store.RevertAll();
            this.problems.ClearAll();
            this.SyncSectionsForFiles(reverted);
            this.InvalidateSearch();
            await this.current.Open();
            const { reverted: template, nothingToRevert } = this.text;
            this.SetStatus(this.FilesMessage(
                template,
                nothingToRevert,
                reverted,
            ));
        });
    }

    /** Writes the tagging rows and unlock entries a project record was made without. */
    async BackfillRows()
    {
        try
        {
            return await BackfillRows({
                sections: this.config.sections,
                fieldSets: this.config.fieldSets,
                store: this.store,
            });
        }
        catch (error)
        {
            console.error(error);
            return 0;
        }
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
    keepsEditsInProject = () => false,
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
        keepsEditsInProject,
    );
    await openingEditor;
}

async function openEditorFor(
    panel,
    drafts,
    layout,
    keepsEditsInProject,
)
{
    try
    {
        const config = await LoadContentConfig();
        const listing = await OpenContentApi(
            config.api,
            drafts,
            path => AskConflictChoice(config.ui, path),
            keepsEditsInProject,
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
        await editor.BackfillRows();
        await editor.SyncHiddenSections();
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

/** Opens the Game rules editor if needed, then shows one section (at an entry); false if absent. */
export async function ShowContentSection(panel, sectionId, entryKey)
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
    await openEditor.OpenSectionEntry(sectionId, entryKey);
    return true;
}

/**
 * Get the navigation keys for the current form without copying its file store.
 * @returns {object|null} Active section, row and query.
 */
export function ContentLocation()
{
    const current = openEditor?.current;
    if (!current?.config?.id)
    {
        return null;
    }
    return {
        section: current.config.id,
        key: current.selected?.key,
        query: current.filterText,
    };
}

/**
 * Revisit a cached section while retaining its edits and undo state.
 * @param {object} place Location captured by ContentLocation.
 */
export async function RestoreContentLocation(place)
{
    const editor = openEditor;
    if (!editor?.SectionConfig(place.section))
    {
        return;
    }
    if (editor.current?.config?.id !== place.section)
    {
        await editor.ShowSection(place.section);
    }
    const current = editor.current;
    if (editor !== openEditor || current?.config?.id !== place.section)
    {
        return;
    }
    if (place.query !== undefined && current.filterText !== place.query)
    {
        current.Filter?.(place.query);
        editor.toolbar.ShowSection(place.section, place.query);
    }
    if (place.key !== undefined && current.selected?.key !== place.key)
    {
        current.SelectKey?.(place.key);
    }
}

/** Gives a section new fields, as a panel does for what is selected; false when absent. */
export function SetSectionFields(sectionId, fields)
{
    const sectionConfig = openEditor?.SectionConfig(sectionId);
    if (!sectionConfig)
    {
        return false;
    }
    sectionConfig.fields = fields;

    return true;
}

/** A section's own top-level fields, cloned; or []. */
export function SectionFields(sectionId)
{
    return structuredClone(openEditor?.SectionConfig(sectionId)?.fields ?? []);
}

/** The fields a section's list field names (such as a rule's sub-fields), cloned; or []. */
export function SectionFieldChildren(sectionId, fieldPath)
{
    const fields = openEditor?.SectionConfig(sectionId)?.fields ?? [];
    const found = fields.find((field) => field.path === fieldPath);

    return structuredClone(found?.fields ?? []);
}

/** Shows a section and opens its New row; false when the section is absent or has no templates. */
export async function NewContentRecord(sectionId)
{
    const shown = await ShowContentSection(null, sectionId);
    const section = openEditor?.sections.get(sectionId);
    if (!shown || !section?.templates?.templates)
    {
        return false;
    }
    section.OpenNew();
    return true;
}

/** Redraws a section from its files when it is the one shown, as after an edit made elsewhere. */
export function RedrawContentSection(sectionId)
{
    openEditor?.InvalidateSearch();
    const section = openEditor?.sections.get(sectionId);
    if (!section || section !== openEditor.current)
    {
        return null;
    }
    return section.Open();
}

/** Redraws the shown section from its files, as after an edit made outside its form. */
export function ReloadShownSection()
{
    return openEditor?.current?.Open();
}

/** The shown section's name and the label of its field at `path`, for naming an undo step. */
export function DescribeShownField(path)
{
    const section = openEditor?.current?.config;
    const field = section?.fields?.find((candidate) => candidate.path === path);
    return {
        section: section?.label ?? null,
        field: field?.label ?? null,
    };
}

/** The file store now, or null while the editor has not opened (for undo snapshots). */
export function OpenContentStoreNow()
{
    return openEditor?.store ?? null;
}

/** The open editor's file store once the editor has opened, or null before. */
export async function ContentEditorStore()
{
    await openingEditor;
    return openEditor?.store ?? null;
}

/** Exports the currently shown Game rules entry as a JSON file. */
export function ExportCurrentContentJson()
{
    openEditor?.current?.ExportJson?.();
}

/** Triggers the file picker to import JSON into the currently shown Game rules entry. */
export function ImportCurrentContentJson()
{
    openEditor?.current?.ImportJson?.();
}

/** Saves unsaved Game rules edits, shown or not; true when it had files to save and report. */
export async function SaveDirtyContentEditor()
{
    const dirty = openEditor?.store.DirtyPaths() ?? [];
    if (dirty.length === 0)
    {
        return false;
    }
    await openEditor.Save();
    return true;
}
