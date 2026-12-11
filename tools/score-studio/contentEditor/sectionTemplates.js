// Everything templates add to one section: the New picker, resolved entries, inherited fields
// and the form head note. A section without a templates kind gets none of it.
import { FillTemplate } from '../../../src/model/textTemplate.js';
import {
    ApplyTemplates,
    LoadEntryTemplates,
    LoadSelfTemplates,
} from './entryTemplates.js';
import { RenderInheritedField } from './inheritedField.js';
import { InferredFields } from './inferFields.js';
import { FieldWritePaths } from './fieldPaths.js';
import { SetOverride } from './inheritedValue.js';
import { RunCreateHooks } from './createHooks.js';
import './tagRowsHook.js';
import './listRowsHook.js';
import { CreateFromTemplate } from './newEntry.js';
import { CreateJoined } from './joinedCreate.js';
import { TemplateHeadLines } from './templateHead.js';
import { TemplatePicker } from './templatePicker.js';
import { KeyPartEntries } from './keyParts.js';
import { RecordSourceRows } from './formKit/recordSources.js';
import joinConfig from './joinConfig.json' with { type: 'json' };

const ID_PART = joinConfig.tokens.id;

export class SectionTemplates
{
    // `entriesOf()` gives the shown entries; `onCreated(key)` shows a new entry; `onOverridden()`
    // redraws the form after an Override switch.
    constructor({
        config,
        store,
        ui,
        renderers,
        templateSource,
        host,
        setStatus,
        hooks,
    })
    {
        this.config = config;
        this.store = store;
        this.ui = ui;
        this.renderers = renderers;
        this.templateSource = templateSource;
        this.setStatus = setStatus;
        this.hooks = hooks;
        this.templates = null;
        this.picker = new TemplatePicker({
            host,
            ui,
            idPrefix: config.idPrefix,
            keyParts: KeyPartEntries(config.join?.keyParts).filter((part) => part.name !== ID_PART),
            withName: Boolean(config.join),
            partChoices: (part) => this.PartChoices(part),
            partDefault: (part) => this.PartDefault(part),
            onCreate: (templateId, id, values) => this.Create(templateId, id, values),
        });
    }

    // The records of the section a key part names, as { value, label } for the New row's picker.
    PartChoices(part)
    {
        return this.hooks.partChoices(part.source).map(({ value, item }) => (
            {
                value,
                label: item?.name || value,
            }
        ));
    }

    // The open project's own record for a part, when its config names where to look and it exists.
    PartDefault(part)
    {
        if (!part.defaultFrom)
        {
            return undefined;
        }
        const listed = this.PartChoices(part).map((choice) => choice.value);
        return RecordSourceRows(part.defaultFrom)
            .map((row) => row.id)
            .find((id) => listed.includes(id));
    }

    async Load(entries)
    {
        const load = this.config.selfTemplates
            ? LoadSelfTemplates
            : LoadEntryTemplates;
        this.templates = await load(
            this.config,
            this.templateSource,
            this.store,
        );
        ApplyTemplates(entries, this.templates);
        this.InferFields(entries);
    }

    // A section with inferFields lists no settings: each entry's come from its resolved value.
    InferFields(entries)
    {
        if (!this.config.inferFields || !this.templates)
        {
            return;
        }
        const overrides = this.config.inferFields === true
            ? {}
            : this.config.inferFields;
        for (const entry of entries)
        {
            const resolved = this.templates.ResolvedValue(entry.Read(), entry.key);
            entry.fields = InferredFields(resolved, overrides);
        }
    }

    ShowPicker()
    {
        this.picker.Render(this.templates);
    }

    HeadLines(entry)
    {
        return TemplateHeadLines(entry, this.ui);
    }

    // The form line of a field the entry may inherit, or null to draw it as usual.
    FieldLine(
        entry,
        field,
        context,
    )
    {
        const inherited = entry.templates?.Inherited(entry.Read());
        if (!inherited || !field.path)
        {
            return null;
        }
        return RenderInheritedField({
            registry: this.renderers,
            ui: this.ui,
            field,
            entryValue: entry.Read(),
            inherited,
            context,
            onOverride: (ticked) =>
                this.Override(
                    entry,
                    field,
                    ticked,
                    inherited,
                ),
        });
    }

    Override(
        entry,
        field,
        ticked,
        inherited,
    )
    {
        const entryValue = entry.Read();
        FieldWritePaths(field).forEach((path) =>
        {
            SetOverride(
                entryValue,
                inherited,
                path,
                ticked,
            );
        });
        this.store.MarkChanged(entry.file);
        this.hooks.onOverridden();
    }

    // A joined section writes the template's block into every home; others add one entry.
    async Create(templateId, id, values = {})
    {
        const create = this.config.join
            ? CreateJoined
            : CreateFromTemplate;
        const result = await create({
            section: this.config,
            store: this.store,
            templates: this.templates,
            entries: this.hooks.entriesOf(),
            templateId,
            id,
            values,
            extension: this.templateSource.extension,
        });
        if (result.problem)
        {
            this.setStatus(result.problem, true);
            return false;
        }
        await RunCreateHooks(this.config.onCreate, {
            id: result.id,
            key: result.key,
            fields: result.fields,
            values,
            templateId,
            section: this.config,
            store: this.store,
        });
        await this.hooks.onCreated(result.key);
        this.setStatus(FillTemplate(this.ui.text.templates.created, { id: result.id }));
        return true;
    }
}
