import config from './playerCalibrationCandidateConfig.json' with { type: 'json' };
import { El } from './dom.js';
import { RenderField } from './fieldRenderers.js';
import { GetFieldValue } from './fieldPaths.js';
import { FieldProblems, ProblemSlots } from './formKit/fieldProblems.js';
import { TextHash } from './textHash.js';
import { PlayerCalibrationCandidate } from './playerCalibrationCandidateModel.js';
import { DomEvent, DomTag, InputType, On } from '../studio/kit/dom.js';

const settings = config.ui;

async function readImport(file, current)
{
    const source = await file.text();
    if (!current())
    {
        return null;
    }
    if (
        typeof source !== config.types.string
        || new TextEncoder().encode(source).byteLength > settings.maxInputBytes
    )
    {
        throw new Error(settings.words.tooLarge);
    }
    const hash = await TextHash(source, settings.hashAlgorithm);
    if (!current())
    {
        return null;
    }
    return { value: JSON.parse(source), hash };
}

class CandidateDialog
{
    constructor({ context, onAdd })
    {
        this.context = context;
        this.onAdd = onAdd;
        this.active = true;
        this.adding = false;
        this.cleanups = [];
        this.documents = {};
        this.documentNames = {};
        this.documentHashes = {};
        this.versions = {};
        this.message = config.rootPath;
        this.focusBefore = document.activeElement;
    }

    Owned()
    {
        return this.active && !this.context.signal.aborted && this.dialog.isConnected;
    }

    Current(role, version)
    {
        return this.Owned() && this.versions[role] === version;
    }

    Listen(target, event, listener)
    {
        this.cleanups.push(On(target, event, listener));
    }

    ImportControl(role)
    {
        const input = El(DomTag.Input, {
            attributes: {
                type: InputType.file,
                accept: settings.accept,
                [settings.roleAttribute]: role.key,
                [settings.attributes.ariaLabel]: role.label,
            },
        });
        this.Listen(input, DomEvent.Change, () => this.Load(role.key, input.files?.[config.zero]));
        return El(DomTag.Label, { text: role.label }, [input]);
    }

    Command(label, command, run)
    {
        const button = El(DomTag.Button, {
            text: label,
            className: this.context.ui.classes.button,
            attributes: {
                type: InputType.button,
                [settings.commandAttribute]: command,
            },
        });
        this.Listen(button, DomEvent.Click, run);
        return button;
    }

    BuildBody()
    {
        return El(DomTag.Div, { className: settings.classes.body }, [
            El(
                DomTag.Div,
                { className: settings.classes.imports },
                settings.roles.map(role => this.ImportControl(role)),
            ),
            this.status,
            El(DomTag.Paragraph, { text: settings.words.pending }),
            this.inspection,
        ]);
    }

    BuildPanel()
    {
        return El(DomTag.Div, { className: settings.classes.panel }, [
            El(DomTag.Heading3, {
                className: settings.classes.heading,
                text: settings.words.title,
            }),
            this.BuildBody(),
            El(DomTag.Div, { className: settings.classes.actions }, [this.cancel, this.add]),
        ]);
    }

    BuildDialog()
    {
        this.status = El(DomTag.Paragraph, {
            className: settings.classes.status,
            attributes: { role: settings.statusRole },
        });
        this.inspection = El(DomTag.Div, { className: settings.classes.inspection });
        this.cancel = this.Command(
            settings.words.cancel,
            settings.commands.cancel,
            () => this.Close(true),
        );
        this.add = this.Command(settings.words.add, settings.commands.add, () => this.AttemptAdd());
        const dialog = El(DomTag.Dialog, { className: settings.classes.dialog }, [
            this.BuildPanel(),
        ]);
        for (const [name, value] of Object.entries(settings.cssVariables))
        {
            dialog.style.setProperty(name, value);
        }
        return dialog;
    }

    Open()
    {
        this.dialog = this.BuildDialog();
        this.WireClose();
        if (this.context.signal.aborted)
        {
            this.Close(false);
            return this;
        }
        document.body.append(this.dialog);
        this.dialog.showModal();
        if (this.Owned())
        {
            this.Refresh();
            this.dialog.querySelector(DomTag.Input)?.focus();
        }
        else
        {
            this.Close(false);
        }
        return this;
    }

    WireClose()
    {
        this.Listen(this.dialog, DomEvent.Close, () => this.Close(true));
        this.Listen(this.dialog, DomEvent.Cancel, event =>
        {
            event.preventDefault();
            this.Close(true);
        });
        this.Listen(this.context.signal, settings.abortEvent, () => this.Close(false));
    }

    Close(restoreFocus = false)
    {
        if (!this.active)
        {
            return;
        }
        this.active = false;
        for (const cleanup of this.cleanups.splice(config.zero))
        {
            cleanup();
        }
        if (this.dialog.open)
        {
            this.dialog.close();
        }
        this.dialog.remove();
        this.documents = {};
        this.documentNames = {};
        this.documentHashes = {};
        this.inspection.replaceChildren();
        this.dialog.replaceChildren();
        if (restoreFocus && this.focusBefore?.isConnected)
        {
            this.focusBefore.focus();
        }
        this.focusBefore = null;
    }

    async Load(role, file)
    {
        if (!this.Owned() || !file)
        {
            return;
        }
        const version = (this.versions[role] || config.zero) + config.unit;
        this.versions[role] = version;
        delete this.documents[role];
        delete this.documentNames[role];
        delete this.documentHashes[role];
        this.message = settings.words.loading;
        this.Refresh();
        if (
            !Number.isFinite(file.size) || file.size < config.zero
            || file.size > settings.maxInputBytes
        )
        {
            this.message = settings.words.invalidFile;
            this.Refresh();
            return;
        }
        await this.LoadCurrent(role, file, version);
    }

    async LoadCurrent(role, file, version)
    {
        let imported;
        try
        {
            imported = await readImport(file, () => this.Current(role, version));
        }
        catch
        {
            if (this.Current(role, version))
            {
                this.message = settings.words.readFailure;
                this.Refresh();
            }
            return;
        }
        if (!imported || !this.Current(role, version))
        {
            return;
        }
        this.documents[role] = imported.value;
        this.documentNames[role] = file.name;
        this.documentHashes[role] = imported.hash;
        this.message = config.rootPath;
        this.Refresh();
    }

    Payload()
    {
        return {
            ...this.documents,
            candidatePath: this.documents.annotation?.candidatePath,
        };
    }

    Checked()
    {
        if (!settings.roles.every(role => Object.hasOwn(this.documents, role.key)))
        {
            return null;
        }
        return PlayerCalibrationCandidate.Build({
            ...this.Payload(),
            existingFrames: this.context.store.Root(this.context.section.file)?.frames,
        });
    }

    FieldContext(inspection, path, slots)
    {
        const problems = new FieldProblems();
        return {
            path,
            slots,
            kit: this.context.ui.formKit,
            problems: problems.Scope(settings.scope),
            onChange: () =>
            {},
            refresh: () =>
            {},
            listId: () => config.rootPath,
            entryValue: () => inspection,
        };
    }

    Fields(fields, inspection)
    {
        const slots = new ProblemSlots(this.context.ui.formKit);
        return fields.flatMap(field =>
        {
            const value = GetFieldValue(inspection, field.path);
            return value === undefined
                ? []
                : [RenderField(
                    this.context.renderers,
                    this.context.ui,
                    { ...field, readOnly: true },
                    value,
                    this.FieldContext(inspection, field.path, slots),
                )];
        });
    }

    Inspect(checked)
    {
        const inspection = {
            ...this.documents,
            documentNames: this.documentNames,
            documentHashes: this.documentHashes,
            originalCalibrationReference: checked?.originalCalibrationReference,
        };
        const typed = checked?.candidate
            ? this.Fields(settings.inspectionFields, inspection)
            : [];
        const details = El(DomTag.Details, {}, [
            El(DomTag.Summary, { text: settings.words.details }),
            ...this.Fields(settings.detailFields, inspection),
        ]);
        this.inspection.replaceChildren(
            ...this.Fields(settings.documentFields, inspection),
            ...typed,
            details,
        );
    }

    Refresh(override)
    {
        if (!this.Owned())
        {
            return;
        }
        const checked = override || this.Checked();
        const problems = checked?.problems || [];
        this.add.disabled = this.adding || !checked?.candidate;
        this.status.textContent = this.message || (problems.length
            ? problems.map(problem =>
                settings.problemMessages[problem.code]
                || settings.words.stale
            ).join(settings.messageJoiner)
            : checked?.candidate
            ? settings.words.ready
            : settings.words.waiting);
        this.Inspect(checked);
    }

    async AttemptAdd()
    {
        if (!this.Owned() || this.adding || this.add.disabled)
        {
            return;
        }
        this.adding = true;
        this.add.disabled = true;
        let result;
        try
        {
            result = await this.onAdd(this.Payload());
        }
        catch
        {
            if (this.Owned())
            {
                this.message = settings.words.addFailure;
                this.Refresh();
            }
            return;
        }
        if (!this.Owned())
        {
            return;
        }
        if (result.committed)
        {
            this.Close(true);
            return;
        }
        this.adding = false;
        this.Refresh(result);
    }
}

/** @interface Native detached import inspection; no store staging or Save ownership. */
export const PlayerCalibrationCandidateDialog = {
    /**
     * Opens one form-owned dialog with three bounded, versioned JSON imports.
     * @param {object} options Resolved form context and the explicit Add callback.
     * @returns {object} Dialog lifetime with an idempotent Close operation.
     */
    Open(options)
    {
        return new CandidateDialog(options).Open();
    },
};
