// What a person can do with the dock's layouts: apply one, save the current arrangement under a
// name, rename, delete, reset. Names, storage and the limit live in the book; the dialogs, the
// live layout and the hook for "applied" are injected, so this runs in plain node.
import workspace from './dockWorkspace.json' with { type: 'json' };
import {
    ArrangementKey,
    SaveStatus,
} from './dockLayoutBook.js';

const BOOK = workspace.layoutBook;
const DIALOGS = BOOK.dialogs;
const NOTICES = BOOK.notices;

export class DockLayoutManager
{
    /**
     * deps: { book, getLayout(), text(key, tokens), dialogs: { askName(texts, initial),
     * confirm(texts) }, notify(message), onApplied() }.
     */
    constructor(deps)
    {
        this.deps = deps;
        this.baseline = null;
    }

    get CurrentName()
    {
        return this.deps.book.CurrentName;
    }

    /** Takes the current name's definition as what "unchanged" means. */
    Start()
    {
        this.baseline = this.deps.book.BaselineKey(this.CurrentName);
    }

    IsModified()
    {
        const live = ArrangementKey(this.deps.getLayout().ToJSON());
        return live !== this.baseline;
    }

    /** What the menu shows: each layout, the current one marked, and which commands apply. */
    MenuState()
    {
        const book = this.deps.book;
        const current = this.CurrentName;
        const isModified = this.IsModified();
        return {
            layouts: book.Names().map((entry, index) => ({
                name: entry.name,
                isSaved: entry.isSaved,
                isCurrent: entry.name === current,
                isModified: entry.name === current && isModified,
                number: index < BOOK.numberedShortcuts
                    ? index + BOOK.firstNumber
                    : null,
            })),
            canRename: book.IsSaved(current),
            canDelete: book.IsSaved(current),
            canReset: isModified,
        };
    }

    Apply(name)
    {
        const loaded = this.deps.book.Load(name);
        if (!loaded)
        {
            return false;
        }
        this.deps.getLayout().Adopt(loaded);
        this.deps.book.SetCurrentName(name);
        this.baseline = ArrangementKey(loaded.ToJSON());
        this.deps.onApplied();
        return true;
    }

    /** Applies the Nth layout of the menu list (1 is the first). */
    ApplyNumber(number)
    {
        const entry = this.deps.book.Names()[number - BOOK.firstNumber];
        return entry
            ? this.Apply(entry.name)
            : false;
    }

    async SaveCurrent()
    {
        const book = this.deps.book;
        const initial = book.IsSaved(this.CurrentName)
            ? this.CurrentName
            : '';
        const name = await this.#askName(DIALOGS.save, initial);
        if (!name || !(await this.#canTake(name)))
        {
            return false;
        }
        const result = book.Save(name, this.deps.getLayout().ToJSON());
        if (result === SaveStatus.full)
        {
            this.deps.notify(this.#text(NOTICES.limit, { count: book.MaxSaved }));
            return false;
        }
        if (result === SaveStatus.failed)
        {
            this.deps.notify(this.#text(NOTICES.saveFailed));
            return false;
        }
        this.#markSaved(name);
        return true;
    }

    async Rename()
    {
        const book = this.deps.book;
        if (!book.IsSaved(this.CurrentName))
        {
            return false;
        }
        const name = await this.#askName(DIALOGS.rename, this.CurrentName);
        const isOther = name && name !== this.CurrentName;
        if (!isOther || !(await this.#canTake(name)))
        {
            return false;
        }
        if (!book.Rename(this.CurrentName, name))
        {
            this.deps.notify(this.#text(NOTICES.saveFailed));
            return false;
        }
        this.deps.book.SetCurrentName(name);
        this.deps.onApplied();
        return true;
    }

    async Delete()
    {
        const book = this.deps.book;
        const name = this.CurrentName;
        if (!book.IsSaved(name))
        {
            return false;
        }
        const texts = this.#dialogTexts(DIALOGS.delete, { name });
        const isConfirmed = await this.deps.dialogs.confirm(texts);
        if (!isConfirmed)
        {
            return false;
        }
        if (!book.Delete(name))
        {
            this.deps.notify(this.#text(NOTICES.saveFailed));
            return false;
        }
        this.baseline = book.BaselineKey(book.CurrentName);
        this.deps.onApplied();
        return true;
    }

    Reset()
    {
        return this.Apply(this.CurrentName);
    }

    async ResetAll()
    {
        const texts = this.#dialogTexts(DIALOGS.resetAll, {});
        const isConfirmed = await this.deps.dialogs.confirm(texts);
        return isConfirmed
            ? this.Apply(workspace.defaultLayout)
            : false;
    }

    #text(key, tokens = {})
    {
        return this.deps.text(`${BOOK.textArea}.${key}`, tokens);
    }

    #dialogTexts(key, tokens)
    {
        const texts = {};
        for (const part of BOOK.dialogParts)
        {
            texts[part] = this.#text(`${key}.${part}`, tokens);
        }
        return texts;
    }

    async #askName(key, initial)
    {
        const asked = await this.deps.dialogs.askName(this.#dialogTexts(key, {}), initial);
        const name = asked?.trim().slice(0, this.deps.book.MaxNameLength);
        return name || null;
    }

    // A built-in's name is never taken; a saved layout's name is taken only once confirmed.
    async #canTake(name)
    {
        const book = this.deps.book;
        if (book.IsBuiltIn(name))
        {
            this.deps.notify(this.#text(NOTICES.builtinName, { name }));
            return false;
        }
        return book.IsSaved(name)
            ? this.deps.dialogs.confirm(this.#dialogTexts(DIALOGS.replace, { name }))
            : true;
    }

    #markSaved(name)
    {
        this.deps.book.SetCurrentName(name);
        this.baseline = ArrangementKey(this.deps.getLayout().ToJSON());
        this.deps.onApplied();
    }
}
