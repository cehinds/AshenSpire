// The panels under a Mechanics form: rules in plain words, mistakes, Try it and Saves.
// The New and Remove actions sit below them.
import { RuleSentences, StatusNames } from '../../../../src/model/features/ruleText.js';
import { RunnerParts } from '../../../../src/model/features/featureRunner.js';
import { FillTemplate } from '../../../../src/model/textTemplate.js';
import {
    Button,
    El,
    Option,
    TextInput,
} from '../dom.js';
import { ContentStore } from '../contentStore.js';
import { RegisterFeatureInputs } from './featureCatalogCheck.js';
import {
    BuildSectionCatalog,
    CatalogFeatures,
    FamilyFolders,
    FeatureMistakes,
    FilledPartLines,
    FolderFile,
    NeededBy,
    NewFeatureFile,
    NewIdProblem,
} from './featurePanelData.js';
import { SavesPanel } from './savesPanel.js';
import { DomTag } from '../../studio/kit/dom.js';

const EMPTY_TEXT = '';
const NEWLINE = '\n';
const CREATE_FILE = true;

function asText(value)
{
    return typeof value === 'string'
        ? value
        : JSON.stringify(value);
}

export class FeaturePanels
{
    // `section` is the ContentSection whose entries are feature files.
    constructor(section)
    {
        this.section = section;
        this.config = section.config;
        this.store = section.store;
        this.ui = section.ui;
        this.text = section.ui.mechanics.text;
        this.classes = section.ui.mechanics.classes;
        this.message = EMPTY_TEXT;
        this.host = null;
        this.saves = new SavesPanel(this);
        RegisterFeatureInputs(this.config.id, () => this.Inputs());
    }

    Words(key, words = {})
    {
        return FillTemplate(this.text[key], words);
    }

    // Loads the feature JSON and every family's files before the section's checks first run.
    async Load()
    {
        const files = Object.values(this.config.featureFiles);
        await Promise.all(files.map((file) => this.store.Load(file)));
        await Promise.all(this.FamilyFolders().map((folder) => this.LoadFolder(folder)));
    }

    FamilyFolders()
    {
        const parent = this.store.Root(this.config.featureFiles.parent);
        return FamilyFolders(parent, this.config.featuresFolder);
    }

    async LoadFolder(folder)
    {
        const names = await this.store.api.ListFolder(folder);
        const files = names.map((name) => FolderFile(folder, name));
        await Promise.all(files.map((file) => this.store.Load(file)));
    }

    Features()
    {
        return this.section.entries.map((entry) => entry.Read());
    }

    // Every family's features, this section's own entries first; ids are unique across them.
    AllFeatures()
    {
        return CatalogFeatures({
            ownFeatures: this.Features(),
            ownFolder: this.config.folder,
            familyFolders: this.FamilyFolders(),
            store: this.store,
        });
    }

    Inputs()
    {
        const files = this.config.featureFiles;
        return {
            parent: this.store.Root(files.parent),
            templates: this.store.Root(files.templates),
            methods: this.store.Root(files.methods),
            features: this.AllFeatures(),
            warningCodes: this.config.warningCodes,
        };
    }

    // The empty panel host for the drawn form; Update fills it after every change.
    Render()
    {
        this.host = El(DomTag.Div, { className: this.classes.panels });
        return this.host;
    }

    Update()
    {
        const entry = this.section.selected;
        if (!this.host || !entry)
        {
            return;
        }
        const feature = entry.Read();
        const built = BuildSectionCatalog(this.Inputs());
        this.host.replaceChildren(
            this.RulesPanel(built, feature),
            this.MistakesPanel(built, feature),
            this.TryPanel(built, feature),
            this.saves.Render(entry, feature),
            this.Actions(entry, feature),
        );
    }

    Panel(
        titleKey,
        lines,
        hint = EMPTY_TEXT,
    )
    {
        return this.PanelWith(
            this.Words(titleKey),
            lines,
            hint,
        );
    }

    PanelWith(
        titleText,
        lines,
        hint = EMPTY_TEXT,
    )
    {
        const title = El(DomTag.Div, {
            className: this.classes.panelTitle,
            text: titleText,
            title: hint,
        });
        return El(
            DomTag.Div,
            { className: this.classes.panel },
            [
                title,
                ...lines,
            ],
        );
    }

    Line(
        text,
        className = EMPTY_TEXT,
        title = EMPTY_TEXT,
    )
    {
        const classNames = [
            this.classes.panelLine,
            className,
        ];
        return El(DomTag.Div, {
            className: classNames.filter(Boolean).join(' '),
            text,
            title,
        });
    }

    // A label-left, value-right line, with the full value (or `hover`) on hover.
    ValueLine(
        label,
        value,
        hover = asText(value),
    )
    {
        const valueText = asText(value);
        const children = [
            El(DomTag.Span, { text: label }),
            El(DomTag.Span, { className: this.classes.lineValue, text: valueText }),
        ];
        return El(
            DomTag.Div,
            { className: this.classes.panelLine, title: hover },
            children,
        );
    }

    RulesPanel(built, feature)
    {
        const compiled = built.catalog?.features[feature.id] ?? feature;
        const sentences = built.catalog
            ? RuleSentences(built.catalog, compiled, this.RowStatusNames(built.catalog))
            : [];
        const lines = sentences.length > 0
            ? sentences.map((sentence) => this.Line(sentence))
            : [this.Line(this.Words('noRules'))];
        return this.Panel('rulesTitle', lines);
    }

    // Names for statuses that have a row but no feature file, keyed as features.json says.
    RowStatusNames(catalog)
    {
        const statusRows = this.store.Root(this.config.featureFiles.statusRows);
        return StatusNames(statusRows, catalog.parent.statusNames);
    }

    MistakesPanel(built, feature)
    {
        const mistakes = FeatureMistakes(
            built,
            feature,
            this.config.warningCodes,
        );
        const shown = mistakes.map((mistake) =>
        {
            const text = mistake.path
                ? this.Words('mistakeLine', mistake)
                : mistake.text;
            return mistake.warning
                ? this.Line(
                    text,
                    this.classes.warning,
                    this.Words('warningTitle'),
                )
                : this.Line(text, this.classes.mistake);
        });
        return this.Panel(
            'mistakesTitle',
            shown.length > 0
                ? shown
                : [this.Line(this.Words('noMistakes'))],
        );
    }

    TryPanel(built, feature)
    {
        const builtFeature = built.catalog?.features[feature.id];
        const parts = builtFeature
            ? RunnerParts(builtFeature, built.catalog)
            : {};
        const lines = FilledPartLines(parts)
            .filter((line) => line.path)
            .map((line) => this.ValueLine(line.path, line.value));
        return this.Panel(
            'tryTitle',
            lines.length > 0
                ? lines
                : [this.Line(this.Words('noParts'))],
            this.Words('tryTitleHint'),
        );
    }

    Actions(entry, feature)
    {
        const idInput = TextInput(
            EMPTY_TEXT,
            () =>
            {},
            { className: this.ui.classes.control },
        );
        idInput.placeholder = this.Words('newId');
        idInput.title = this.Words('newIdTitle');
        const templateSelect = this.TemplateSelect();
        const onNew = () => this.New(idInput.value.trim(), templateSelect.value);
        const children = [
            idInput,
            templateSelect,
            Button(
                this.Words('newButton'),
                this.ui.classes.button,
                onNew,
                this.Words('newButtonTitle'),
            ),
            Button(
                this.Words('removeButton'),
                this.ui.classes.button,
                () => this.Remove(entry, feature).catch((error) => this.Say(error.message)),
                this.Words('removeButtonTitle'),
            ),
            El(DomTag.Span, { className: this.classes.message, text: this.message }),
        ];
        return El(
            DomTag.Div,
            { className: this.classes.actions },
            children,
        );
    }

    TemplateSelect()
    {
        const templates = this.store.Root(this.config.featureFiles.templates) || {};
        const names = Object.keys(templates).filter((name) => typeof templates[name] === 'object');
        const options = names.map((name) => Option(name, name));
        const select = El(
            DomTag.Select,
            {
                className: this.ui.classes.control,
                title: this.Words('templateTitle'),
            },
            options,
        );
        return select;
    }

    Say(message)
    {
        this.message = message;
        this.Update();
    }

    // Writes a new feature file through the create-only save; false when it was refused.
    async CreateFile(file, value)
    {
        const json = JSON.stringify(
            value,
            null,
            this.ui.sizes.jsonIndent,
        );
        try
        {
            await this.store.api.SaveFile(
                file,
                `${json}${NEWLINE}`,
                EMPTY_TEXT,
                CREATE_FILE,
            );
            return true;
        }
        catch (error)
        {
            this.Say(error.message);
            return false;
        }
    }

    async New(featureId, templateName)
    {
        const existing = this.AllFeatures().map((feature) => feature?.id);
        const problem = NewIdProblem(
            featureId,
            this.config.newIdPattern,
            existing,
        );
        if (problem)
        {
            this.Say(this.Words(problem, { id: featureId }));
            return;
        }
        const { file, value } = NewFeatureFile({
            folder: this.config.folder,
            extension: this.config.fileExtension,
            featureId,
            templateName,
            templates: this.store.Root(this.config.featureFiles.templates) || {},
        });
        if (!await this.CreateFile(file, value))
        {
            return;
        }
        await this.section.Open();
        const made = this.section.entries.find((entry) => entry.file === file);
        if (made)
        {
            this.section.Select(made);
        }
        this.Say(this.Words('newDone', { file: ContentStore.ShortName(file) }));
    }

    async Remove(entry, feature)
    {
        const joiner = this.text.listJoiner;
        const others = this.AllFeatures().filter((other) => other !== feature);
        const neededBy = NeededBy(others, feature.id);
        if (neededBy.length > 0)
        {
            this.Say(this.Words('removeNeededBy', { names: neededBy.join(joiner) }));
            return;
        }
        const status = feature[this.config.statusKey];
        const uses = status
            ? await this.store.api.WhereUsed(status)
            : [];
        if (uses.length > 0)
        {
            const cards = uses.map((use) => use.name).join(joiner);
            this.Say(this.Words('removeUsed', { cards }));
            return;
        }
        this.Say(this.Words('removeUnavailable', { file: entry.file }));
    }
}
