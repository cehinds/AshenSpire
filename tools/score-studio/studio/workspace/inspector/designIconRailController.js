// Pure, DOM-free controller for the Card Icon Rail (balanceCardIconRail.json)
// used by both Design Studio and File > Save: manages working state, Undo/Redo, and live preview.
import viewTable from '../../cardIconsView.json' with { type: 'json' };
import designCfg from '../config/designStudio.json' with { type: 'json' };
import {
    CanDeleteTemplate,
    CloneValue,
    DeleteTemplate,
    PreviewDocumentFor,
    SaveAsTemplate,
    SaveTemplate,
    SetActiveTemplate,
    SyncGroupMax,
    WorkingFor,
} from '../../cardIconsModel.js';
import { CardIconsStore } from '../../cardIconsStore.js';
import { SetRailPreviewDocument } from '../../../../../src/model/cardIconRailConfig.js';
import { Notify, TextGroup } from '../../kit/text.js';

const iconText = TextGroup(designCfg.defaults.cardIconsGroup);
const MAX_HISTORY = designCfg.defaults.maxIconHistory;

/** Controller for Card Icon Rail editing with Undo/Redo, templates, and live preview. */
export class DesignIconRailController
{
    constructor(store = null)
    {
        this.store = store || new CardIconsStore();
        this.railDocument = null;
        this.templateId = viewTable.baseTemplateId;
        this.pendingTemplateId = viewTable.baseTemplateId;
        this.activeDraft = viewTable.baseTemplateId;
        this.working = null;
        this.baselineText = '';
        this.undoStack = [];
        this.redoStack = [];
        this.listeners = new Set();
        this.loadingPromise = null;
    }

    Subscribe(listener)
    {
        this.listeners.add(listener);
        return () => this.listeners.delete(listener);
    }

    notifyListeners()
    {
        for (const listener of [...this.listeners])
        {
            listener();
        }
    }

    async EnsureLoaded()
    {
        if (this.railDocument)
        {
            this.applyPreview();
            return this.railDocument;
        }
        if (!this.loadingPromise)
        {
            this.loadingPromise = this.store.Load().then((doc) =>
            {
                this.railDocument = doc;
                this.baselineText = this.store.TextOf(doc);
                this.activeDraft = doc.activeTemplate;
                this.templateId = this.activeDraft;
                this.pendingTemplateId = this.templateId;
                this.working = WorkingFor(doc, this.templateId);
                this.applyPreview();
                this.notifyListeners();
                return doc;
            });
        }
        return this.loadingPromise;
    }

    TemplateName()
    {
        if (!this.railDocument)
        {
            return viewTable.baseTemplateId;
        }
        return this.railDocument.templates?.[this.templateId]?.name || this.templateId;
    }

    Candidate()
    {
        if (!this.railDocument || !this.working)
        {
            return null;
        }
        const saved = SaveTemplate(this.railDocument, this.templateId, this.working);
        return SetActiveTemplate(saved, this.activeDraft);
    }

    IsDirty()
    {
        if (!this.railDocument || !this.working)
        {
            return false;
        }
        return this.store.TextOf(this.Candidate()) !== this.baselineText;
    }

    CanUndo()
    {
        return this.undoStack.length > 0;
    }

    CanRedo()
    {
        return this.redoStack.length > 0;
    }

    snapshot()
    {
        return {
            railDocument: CloneValue(this.railDocument),
            templateId: this.templateId,
            pendingTemplateId: this.pendingTemplateId,
            activeDraft: this.activeDraft,
            working: CloneValue(this.working),
        };
    }

    restoreSnapshot(snap)
    {
        this.railDocument = CloneValue(snap.railDocument);
        this.templateId = snap.templateId;
        this.pendingTemplateId = snap.pendingTemplateId;
        this.activeDraft = snap.activeDraft;
        this.working = CloneValue(snap.working);
        this.applyPreview();
        this.notifyListeners();
    }

    pushUndo()
    {
        if (!this.railDocument || !this.working)
        {
            return;
        }
        this.undoStack.push(this.snapshot());
        if (this.undoStack.length > MAX_HISTORY)
        {
            this.undoStack.shift();
        }
        this.redoStack.length = 0;
    }

    Undo()
    {
        if (!this.undoStack.length)
        {
            return false;
        }
        this.redoStack.push(this.snapshot());
        this.restoreSnapshot(this.undoStack.pop());
        return true;
    }

    Redo()
    {
        if (!this.redoStack.length)
        {
            return false;
        }
        this.undoStack.push(this.snapshot());
        this.restoreSnapshot(this.redoStack.pop());
        return true;
    }

    Edit(mutator, { recordUndo = true } = {})
    {
        if (!this.working)
        {
            return;
        }
        if (recordUndo)
        {
            this.pushUndo();
        }
        mutator(this.working);
        SyncGroupMax(this.working, viewTable.fallbackGroupMax);
        this.applyPreview();
        this.notifyListeners();
    }

    applyPreview()
    {
        if (this.working)
        {
            SetRailPreviewDocument(PreviewDocumentFor(this.working));
        }
    }

    SelectTemplate(templateId)
    {
        if (!this.railDocument?.templates?.[templateId])
        {
            return;
        }
        this.pushUndo();
        this.templateId = templateId;
        this.pendingTemplateId = templateId;
        this.working = WorkingFor(this.railDocument, templateId);
        this.applyPreview();
        this.notifyListeners();
        Notify(iconText.status.templateLoaded, { name: this.TemplateName() });
    }

    SetGameUsesTemplate(templateId)
    {
        if (!this.railDocument?.templates?.[templateId])
        {
            return;
        }
        this.pushUndo();
        this.activeDraft = templateId;
        this.notifyListeners();
    }

    async AddNamedTemplate(name)
    {
        const trimmed = String(name || '').trim();
        if (!trimmed || !this.railDocument || !this.working)
        {
            return false;
        }
        this.pushUndo();
        const added = SaveAsTemplate(this.railDocument, trimmed, this.working);
        this.railDocument = added.railDocument;
        this.templateId = added.templateId;
        this.pendingTemplateId = added.templateId;
        this.notifyListeners();
        await this.Save();
        Notify(iconText.status.templateAdded, { name: trimmed });
        return true;
    }

    async DeleteActiveTemplateConfirmed()
    {
        const id = this.templateId;
        if (!CanDeleteTemplate(this.railDocument, id))
        {
            return false;
        }
        const name = this.railDocument.templates[id].name;
        this.pushUndo();
        this.railDocument = DeleteTemplate(this.railDocument, id);
        this.activeDraft = this.activeDraft === id ? viewTable.baseTemplateId : this.activeDraft;
        this.templateId = viewTable.baseTemplateId;
        this.pendingTemplateId = viewTable.baseTemplateId;
        this.working = WorkingFor(this.railDocument, this.templateId);
        this.applyPreview();
        this.notifyListeners();
        await this.Save();
        Notify(iconText.status.templateDeleted, { name });
        return true;
    }

    async Save()
    {
        if (!this.railDocument || !this.working)
        {
            return false;
        }
        const saved = await this.store.Save(this.Candidate());
        this.railDocument = saved;
        this.activeDraft = saved.activeTemplate;
        this.baselineText = this.store.TextOf(saved);
        this.notifyListeners();
        Notify(iconText.status.saved, { path: viewTable.filePath });
        return true;
    }

    async SaveIfDirty()
    {
        if (this.IsDirty())
        {
            return this.Save();
        }
        return false;
    }
}

let sharedController = null;

/** Shared Card Icon Rail controller used by Design Studio and File > Save. */
export function SharedIconRailController()
{
    sharedController ||= new DesignIconRailController();
    return sharedController;
}
