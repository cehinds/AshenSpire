// The panels under a Mechanics form: the rules in plain words, the mistakes, the filled engine
// parts (Try it), where cards use the status, and the New and Remove actions.
import { RuleSentences } from '../../../../src/model/features/ruleText.js';
import { FillTemplate } from '../../../../src/model/textTemplate.js';
import { Button, El, Option, TextInput } from '../dom.js';
import { ContentStore } from '../contentStore.js';
import { RegisterFeatureInputs } from './featureCatalogCheck.js';
import {
    BuildSectionCatalog,
    FeatureMistakes,
    FilledPartLines,
    NeededBy,
    NewFeatureFile,
    NewIdProblem,
} from './featurePanelData.js';

const EMPTY_TEXT = '';
const NEWLINE = '\n';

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
        this.usage = new Map();
        RegisterFeatureInputs(this.config.id, () => this.Inputs());
    }

    Words(key, words = {})
    {
        return FillTemplate(this.text[key], words);
    }

    // Loads the feature JSON before the section's checks first run; saved uses are asked again.
    Load()
    {
        this.usage.clear();
        const files = Object.values(this.config.featureFiles);
        return Promise.all(files.map((file) => this.store.Load(file)));
    }

    Features()
    {
        return this.section.entries.map((entry) => entry.Read());
    }

    Inputs()
    {
        const files = this.config.featureFiles;
        return {
            parent: this.store.Root(files.parent),
            templates: this.store.Root(files.templates),
            methods: this.store.Root(files.methods),
            features: this.Features(),
            warningCodes: this.config.warningCodes,
        };
    }

    // The empty panel host for the drawn form; Update fills it after every change.
    Render()
    {
        this.host = El('div', { className: this.classes.panels });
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
            this.UsedPanel(feature),
            this.Actions(entry, feature),
        );
    }

    Panel(titleKey, lines, hint = EMPTY_TEXT)
    {
        const title = El('div', {
            className: this.classes.panelTitle,
            text: this.Words(titleKey),
            title: hint,
        });
        return El('div', { className: this.classes.panel }, [
            title,
            ...lines,
        ]);
    }

    Line(text, className = EMPTY_TEXT, title = EMPTY_TEXT)
    {
        const classNames = [
            this.classes.panelLine,
            className,
        ];
        return El('div', {
            className: classNames.filter(Boolean).join(' '),
            text,
            title,
        });
    }

    // A label-left, value-right line, with the full value on hover.
    ValueLine(label, value)
    {
        const valueText = asText(value);
        const children = [
            El('span', { text: label }),
            El('span', { className: this.classes.lineValue, text: valueText }),
        ];
        return El('div', { className: this.classes.panelLine, title: valueText }, children);
    }

    RulesPanel(built, feature)
    {
        const compiled = built.catalog?.features[feature.id] ?? feature;
        const sentences = built.catalog
            ? RuleSentences(built.catalog, compiled)
            : [];
        const lines = sentences.length > 0
            ? sentences.map((sentence) => this.Line(sentence))
            : [this.Line(this.Words('noRules'))];
        return this.Panel('rulesTitle', lines);
    }

    MistakesPanel(built, feature)
    {
        const mistakes = FeatureMistakes(built, feature.id, this.config.warningCodes);
        const errorLines = built.error
            ? [this.Line(built.error, this.classes.mistake)]
            : [];
        const lines = mistakes.map((mistake) =>
        {
            const text = this.Words('mistakeLine', mistake);
            return mistake.warning
                ? this.Line(text, this.classes.warning, this.Words('warningTitle'))
                : this.Line(text, this.classes.mistake);
        });
        const shown = [
            ...errorLines,
            ...lines,
        ];
        return this.Panel('mistakesTitle', shown.length > 0
            ? shown
            : [this.Line(this.Words('noMistakes'))]);
    }

    TryPanel(built, feature)
    {
        const parts = built.catalog?.features[feature.id]?.parts ?? {};
        const lines = FilledPartLines(parts)
            .filter((line) => line.path)
            .map((line) => this.ValueLine(line.path, line.value));
        return this.Panel('tryTitle', lines.length > 0
            ? lines
            : [this.Line(this.Words('noParts'))], this.Words('tryTitleHint'));
    }

    // The saved entries that name the status, from the shared Where used scan; asked once each.
    Uses(statusId)
    {
        if (!this.usage.has(statusId))
        {
            const asked = this.store.api.WhereUsed(statusId).then((uses) =>
            {
                this.usage.set(statusId, uses);
                this.Update();
                return uses;
            }, (error) =>
            {
                this.usage.set(statusId, []);
                this.Say(error.message);
                return [];
            });
            this.usage.set(statusId, asked);
        }
        return this.usage.get(statusId);
    }

    UsedPanel(feature)
    {
        const status = feature[this.config.statusKey];
        if (!status)
        {
            return this.Panel('usedTitle', [this.Line(this.Words('notStatus'))]);
        }
        const uses = this.Uses(status);
        if (!Array.isArray(uses))
        {
            return this.Panel('usedTitle', [this.Line(this.Words('usedLoading'))]);
        }
        const countKey = uses.length > 0
            ? 'usedCount'
            : 'notUsed';
        const count = this.Line(this.Words(countKey, {
            count: uses.length,
            status,
        }));
        const lines = uses.map((use) => this.Line(this.Words('usedLine', use)));
        return this.Panel('usedTitle', [
            count,
            ...lines,
        ]);
    }

    Actions(entry, feature)
    {
        const idInput = TextInput(EMPTY_TEXT, () =>
        {}, { className: this.ui.classes.control });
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
            El('span', { className: this.classes.message, text: this.message }),
        ];
        return El('div', { className: this.classes.actions }, children);
    }

    TemplateSelect()
    {
        const templates = this.store.Root(this.config.featureFiles.templates) || {};
        const names = Object.keys(templates).filter((name) => typeof templates[name] === 'object');
        const options = names.map((name) => Option(name, name));
        const select = El('select', {
            className: this.ui.classes.control,
            title: this.Words('templateTitle'),
        }, options);
        return select;
    }

    Say(message)
    {
        this.message = message;
        this.Update();
    }

    async New(featureId, templateName)
    {
        const existing = this.Features().map((feature) => feature?.id);
        const problem = NewIdProblem(featureId, this.config.newIdPattern, existing);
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
        });
        const text = `${JSON.stringify(value, null, this.ui.sizes.jsonIndent)}${NEWLINE}`;
        try
        {
            await this.store.api.SaveFile(
                file,
                text,
                EMPTY_TEXT,
            );
        }
        catch (error)
        {
            this.Say(error.message);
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
        const others = this.Features().filter((other) => other !== feature);
        const neededBy = NeededBy(others, feature.id);
        if (neededBy.length > 0)
        {
            this.Say(this.Words('removeNeededBy', { names: neededBy.join(joiner) }));
            return;
        }
        const status = feature[this.config.statusKey];
        const uses = status
            ? await this.Uses(status)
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
