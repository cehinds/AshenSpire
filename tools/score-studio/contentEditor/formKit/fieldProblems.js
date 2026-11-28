// Mistakes shown on the field: any check reports { path, message } and the field at that path
// turns red with the message under it. Save stays held while any problem remains.
const PATH_SEPARATOR = '.';
const FIELD_OWNER_PREFIX = 'field:';

// The problem path of a list item or sub-field: parent and key joined by a dot.
export function ChildPath(parentPath, key)
{
    return parentPath
        ? `${parentPath}${PATH_SEPARATOR}${key}`
        : String(key);
}

function isUnder(path, parentPath)
{
    if (!parentPath)
    {
        return true;
    }
    return path === parentPath || path.startsWith(`${parentPath}${PATH_SEPARATOR}`);
}

// One entry's problems, grouped by who reported them so a re-run replaces only its own.
class ProblemScope
{
    constructor(onChange)
    {
        this.onChange = onChange;
        this.owners = new Map();
    }

    Report(owner, problems)
    {
        const list = problems || [];
        const hadAny = (this.owners.get(owner) || []).length > 0;
        if (list.length === 0)
        {
            this.owners.delete(owner);
        }
        else
        {
            this.owners.set(owner, list);
        }
        if (hadAny || list.length > 0)
        {
            this.onChange();
        }
    }

    // A field's own check: one owner per field path, so fixing the field clears it.
    ReportField(path, message)
    {
        const problems = message
            ? [{ path, message }]
            : [];
        this.Report(`${FIELD_OWNER_PREFIX}${path}`, problems);
    }

    // Drops every field's own problems before a redraw, which reports the live ones again.
    ResetFields()
    {
        const fieldOwners = [...this.owners.keys()].filter((owner) =>
        {
            return owner.startsWith(FIELD_OWNER_PREFIX);
        });
        fieldOwners.forEach((owner) => this.owners.delete(owner));
        if (fieldOwners.length > 0)
        {
            this.onChange();
        }
    }

    All()
    {
        return [...this.owners.values()].flat();
    }

    At(path)
    {
        return this.All().filter((found) => found.path === path);
    }

    Under(path)
    {
        return this.All().filter((found) => isUnder(found.path, path));
    }
}

// Every entry's problems; `onChange` runs whenever one is added or cleared.
export class FieldProblems
{
    constructor(onChange = () => {})
    {
        this.onChange = onChange;
        this.scopes = new Map();
    }

    // The problems of one entry; `scopeKey` names it uniquely across sections and files.
    Scope(scopeKey)
    {
        if (!this.scopes.has(scopeKey))
        {
            this.scopes.set(scopeKey, new ProblemScope(() => this.onChange()));
        }
        return this.scopes.get(scopeKey);
    }

    Count()
    {
        return [...this.scopes.values()].reduce((total, scope) => total + scope.All().length, 0);
    }

    // Forgets every problem, as after a revert that reloads the files from disk.
    ClearAll()
    {
        const hadAny = this.Count() > 0;
        this.scopes.clear();
        if (hadAny)
        {
            this.onChange();
        }
    }
}

// The controls of the drawn form that can show a problem; redrawn forms start a fresh set.
export class ProblemSlots
{
    // `kit` is the formKit block of contentEditorUi.json.
    constructor(kit)
    {
        this.classes = kit.classes;
        this.joiner = kit.text.messageJoiner;
        this.slots = [];
    }

    // A problem at `path` marks `control` red; `line` lists every problem at or under it.
    Add({ path, control, line })
    {
        this.slots.push({
            path,
            control,
            line,
        });
    }

    Show(scope)
    {
        for (const slot of this.slots)
        {
            const exact = scope.At(slot.path);
            slot.control?.classList.toggle(this.classes.hasProblem, exact.length > 0);
            if (slot.line)
            {
                const messages = scope.Under(slot.path).map((found) => found.message);
                slot.line.textContent = messages.join(this.joiner);
                slot.line.hidden = messages.length === 0;
            }
        }
    }
}
