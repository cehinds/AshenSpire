// The Card icons view of the customization pane: edit the rail every card face draws, keep named
// templates of it, and save it to its config file through the Game content API.
import viewTable from './cardIconsView.json' with { type: 'json' };
import {
    CanDeleteTemplate,
    DeleteTemplate,
    PreviewDocumentFor,
    SaveAsTemplate,
    SaveTemplate,
    SetActiveTemplate,
    SetAtPath,
    SyncGroupMax,
    WorkingFor,
} from './cardIconsModel.js';
import { CardIconsStore } from './cardIconsStore.js';
import { CardIconsPreview } from './cardIconsPreview.js';
import { RenderGroups } from './cardIconsGroups.js';
import { RenderIcons } from './cardIconsIcons.js';
import {
    Make,
    Section,
    SettingRow,
} from './cardIconsParts.js';
import { Toast } from './toast.js';
import { SetRailPreviewDocument } from '../../../src/model/cardIconRailConfig.js';
import { ConfirmDeckChange } from '../deckConfirm.js';
import {
    DialogValues,
    RenderActions,
    RenderButton,
    RenderDialog,
    RenderHeading,
    RenderNameField,
    ShowDialog,
} from '../dialogKit.js';
import { StudioText } from '../studioText.js';

const { classes } = viewTable;
const QUIET_KEY = 'structural';

function optionElements(railDocument)
{
    return Object.entries(railDocument.templates).map(([id, template]) =>
    {
        const name = id === viewTable.baseTemplateId
            ? StudioText('cardIcons.template.baseTag', { name: template.name })
            : template.name;
        return Make('option', '', {
            value: id,
            textContent: name,
        });
    });
}

function buttonElement(textKey, tipKey, onClick)
{
    const button = Make('button', classes.button, {
        type: 'button',
        textContent: StudioText(textKey),
        title: StudioText(tipKey),
    });
    button.addEventListener('click', onClick);
    return button;
}

function templateSelect(railDocument, value, labelKey, onChange)
{
    const select = Make('select', classes.settingInput, {
        title: StudioText(labelKey),
    });
    select.setAttribute('aria-label', StudioText(labelKey));
    select.append(...optionElements(railDocument));
    select.value = value;
    select.addEventListener('change', () => onChange(select.value));
    return select;
}

export class CardIconsView
{
    constructor()
    {
        this.store = new CardIconsStore();
        this.element = Make('div', classes.view, { id: viewTable.viewId });
        this.railDocument = null;
        this.templateId = viewTable.baseTemplateId;
        this.pendingTemplateId = viewTable.baseTemplateId;
        this.activeDraft = viewTable.baseTemplateId;
        this.working = null;
        this.baselineText = '';
        this.preview = new CardIconsPreview();
        this.refreshTimer = null;
        this.status = Make('span', classes.status);
        this.toolbar = Make('div', classes.toolbar);
        this.body = Make('div');
        this.element.append(this.toolbar, this.preview.element, this.body);
    }

    /** The context the parts edit through: the working copy and the one way to change it. */
    Context()
    {
        return {
            Working: () => this.working,
            Edit: (mutator, options = {}) => this.Edit(mutator, options),
        };
    }

    /** Loads the file the first time, then keeps the owner's unsaved edits across visits. */
    async Show()
    {
        if (this.railDocument)
        {
            this.Draw();
            return;
        }
        this.status.textContent = StudioText('cardIcons.status.loading');
        this.railDocument = await this.store.Load();
        this.baselineText = this.store.TextOf(this.railDocument);
        this.activeDraft = this.railDocument.activeTemplate;
        this.templateId = this.activeDraft;
        this.pendingTemplateId = this.templateId;
        this.working = WorkingFor(this.railDocument, this.templateId);
        this.Draw();
    }

    Draw()
    {
        this.drawToolbar();
        this.drawBody();
        this.applyPreview();
        this.preview.Refresh();
        this.updateStatus();
    }

    candidate()
    {
        const saved = SaveTemplate(this.railDocument, this.templateId, this.working);
        return SetActiveTemplate(saved, this.activeDraft);
    }

    isDirty()
    {
        return this.store.TextOf(this.candidate()) !== this.baselineText;
    }

    /** Runs one change on the working copy, then repaints what depends on it. */
    Edit(mutator, options = {})
    {
        mutator(this.working);
        SyncGroupMax(this.working, viewTable.fallbackGroupMax);
        this.applyPreview();
        this.updateStatus();
        if (options[QUIET_KEY] !== false)
        {
            this.drawBody();
        }
        clearTimeout(this.refreshTimer);
        this.refreshTimer = setTimeout(
            () => this.preview.Refresh(),
            viewTable.refreshDelayMs,
        );
    }

    applyPreview()
    {
        SetRailPreviewDocument(PreviewDocumentFor(this.working));
    }

    updateStatus()
    {
        const dirty = this.isDirty();
        this.status.classList.toggle(classes.dirty, dirty);
        const readOnly = this.store.reachable ? '' : StudioText('cardIcons.status.readOnly');
        const word = dirty
            ? StudioText('cardIcons.status.dirty')
            : StudioText('cardIcons.status.clean');
        this.status.textContent = readOnly || word;
    }

    drawToolbar()
    {
        const pick = templateSelect(
            this.railDocument,
            this.pendingTemplateId,
            'cardIcons.template.selectLabel',
            value => this.pickTemplate(value),
        );
        const gameUses = templateSelect(
            this.railDocument,
            this.activeDraft,
            'cardIcons.template.gameUsesTip',
            value => this.useTemplate(value),
        );
        const gameLabel = Make('span', '', {
            textContent: StudioText('cardIcons.template.gameUses'),
        });
        const templateLabel = Make('span', '', {
            textContent: StudioText('cardIcons.template.label'),
        });
        this.toolbar.replaceChildren(
            templateLabel,
            pick,
            ...this.toolbarButtons(),
            gameLabel,
            gameUses,
            this.status,
        );
    }

    toolbarButtons()
    {
        const actions = [
            ['save', () => this.Save()],
            ['saveAs', () => this.saveAs()],
            ['load', () => this.loadPending()],
            ['delete', () => this.deletePending()],
        ];
        return actions.map(([name, onClick]) =>
        {
            return buttonElement(
                `cardIcons.template.${name}`,
                `cardIcons.template.${name}Tip`,
                onClick,
            );
        });
    }

    drawBody()
    {
        const rail = Section(StudioText('cardIcons.view.rail'));
        const grid = Make('div', classes.settings);
        for (const spec of viewTable.settings)
        {
            const value = spec.path.split('.').reduce((node, key) => node?.[key], this.working);
            grid.append(SettingRow(spec, value, next =>
            {
                this.Edit(settings => SetAtPath(settings, spec.path, next), { structural: false });
            }));
        }
        rail.append(grid);
        const context = this.Context();
        this.body.replaceChildren(rail, RenderGroups(context), RenderIcons(context));
    }

    pickTemplate(templateId)
    {
        this.pendingTemplateId = templateId;
    }

    useTemplate(templateId)
    {
        this.activeDraft = templateId;
        this.updateStatus();
    }

    loadPending()
    {
        this.templateId = this.pendingTemplateId;
        this.working = WorkingFor(this.railDocument, this.templateId);
        this.Draw();
        const name = this.railDocument.templates[this.templateId].name;
        Toast(StudioText('cardIcons.status.templateLoaded', { name }));
    }

    /** Writes the loaded template and the choice of the game's template to the config file. */
    async Save()
    {
        try
        {
            const saved = await this.store.Save(this.candidate());
            this.railDocument = saved;
            this.activeDraft = saved.activeTemplate;
            this.baselineText = this.store.TextOf(saved);
            this.drawToolbar();
            this.updateStatus();
            Toast(StudioText('cardIcons.status.saved', { path: viewTable.filePath }));
        }
        catch (error)
        {
            Toast(StudioText('cardIcons.status.failed', { message: error.message }));
            this.status.textContent = StudioText('cardIcons.status.failed', {
                message: error.message,
            });
        }
    }

    /** Saves when the view has unsaved edits; File > Save and Ctrl+S call it. */
    async SaveIfDirty()
    {
        if (this.railDocument && this.isDirty())
        {
            await this.Save();
        }
    }

    async saveAs()
    {
        const dialog = RenderDialog([
            RenderHeading(StudioText('cardIcons.dialogs.saveAsHeading')),
            RenderNameField({
                name: viewTable.dialogFields.name,
                label: StudioText('cardIcons.dialogs.nameLabel'),
                placeholder: StudioText('cardIcons.dialogs.namePlaceholder'),
            }),
            RenderActions([
                RenderButton({
                    label: StudioText('cardIcons.dialogs.cancel'),
                    value: DialogValues.cancel,
                    validates: false,
                }),
                RenderButton({
                    label: StudioText('cardIcons.dialogs.saveAsConfirm'),
                    value: DialogValues.create,
                    primary: true,
                }),
            ]),
        ]);
        const answer = await ShowDialog(dialog);
        const name = String(answer.formData.get(viewTable.dialogFields.name) || '').trim();
        if (answer.value !== DialogValues.create || !name)
        {
            return;
        }
        const added = SaveAsTemplate(this.railDocument, name, this.working);
        this.railDocument = added.railDocument;
        this.templateId = added.templateId;
        this.pendingTemplateId = added.templateId;
        this.drawToolbar();
        await this.Save();
        Toast(StudioText('cardIcons.status.templateAdded', { name }));
    }

    async deletePending()
    {
        const id = this.pendingTemplateId;
        if (!CanDeleteTemplate(this.railDocument, id))
        {
            return;
        }
        const name = this.railDocument.templates[id].name;
        const confirmed = await ConfirmDeckChange(document, {
            heading: StudioText('cardIcons.dialogs.deleteHeading'),
            note: StudioText('cardIcons.dialogs.deleteNote', { name }),
            confirmText: StudioText('cardIcons.dialogs.deleteConfirm'),
            cancelText: StudioText('cardIcons.dialogs.cancel'),
        });
        if (!confirmed)
        {
            return;
        }
        this.railDocument = DeleteTemplate(this.railDocument, id);
        this.activeDraft = this.activeDraft === id ? viewTable.baseTemplateId : this.activeDraft;
        this.pendingTemplateId = viewTable.baseTemplateId;
        if (this.templateId === id)
        {
            this.templateId = viewTable.baseTemplateId;
            this.working = WorkingFor(this.railDocument, this.templateId);
        }
        this.Draw();
        await this.Save();
        Toast(StudioText('cardIcons.status.templateDeleted', { name }));
    }
}
