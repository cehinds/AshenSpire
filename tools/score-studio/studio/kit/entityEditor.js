// Generic entity editor base class for Score Studio galleries (cards, items, etc.).
// Owns selection lookup, guarded edit + history + render + draft, live burst edits,
// insertion, removal, and StudioSettings-driven scoring overrides.
import { ReadNumberFields } from './numberField.js';

/** Base class for gallery entity editors; subclasses supply hooks and JSON-driven config. */
export class EntityEditor
{
    constructor(config)
    {
        this.list = config.list;
        this.keyField = config.keyField;
        this.selectedKey = config.selectedKey;
        this.pushHistory = config.pushHistory;
        this.saveDraft = config.saveDraft;
        this.overrideRules = config.overrideRules;
        this.overridesMap = config.overridesMap;
        this.entityOverrideField = config.entityOverrideField ?? null;
        this.defaultAutoName = config.defaultAutoName ?? false;
        this.liveAutoName = config.liveAutoName ?? this.defaultAutoName;
        this.overrideAutoName = config.overrideAutoName ?? this.defaultAutoName;
        this.overrideThroughEdit = config.overrideThroughEdit ?? false;
    }

    /** The currently selected entity in the list, or null when none matches. */
    Selected()
    {
        const key = this.selectedKey();
        return this.list().find(entity => entity[this.keyField] === key) ?? null;
    }

    /** Runs one edit on the selected entity: guard -> history -> mutate -> render -> draft. */
    Edit(applyEdit, options = {})
    {
        const entity = this.Selected();
        if (!entity || (options.canEdit && !options.canEdit(entity)))
        {
            return null;
        }
        if (options.recordHistory !== false)
        {
            this.pushHistory();
        }
        const beforeEdit = JSON.stringify(entity);
        applyEdit(entity);
        this.afterEdit(entity, beforeEdit, options);
        this.renderAfterEdit(entity, options);
        this.saveDraft({ autoName: options.autoName ?? this.defaultAutoName });
        return entity;
    }

    /** Applies a burst-throttled live edit; skips history when the edit leaves the entity unchanged. */
    EditLive(burst, applyEdit)
    {
        const entity = this.Selected();
        if (!entity)
        {
            return false;
        }
        const probe = structuredClone(entity);
        applyEdit(probe);
        if (JSON.stringify(probe) === JSON.stringify(entity))
        {
            return false;
        }
        burst.begin();
        applyEdit(entity);
        this.afterLiveEdit(entity);
        this.saveDraft({ autoName: this.liveAutoName });
        return true;
    }

    /** Records history, prepends a new entity, refreshes views, saves draft and notifies. */
    Insert(buildOrEntity, options = {})
    {
        const before = options.beforeInsert?.();
        this.pushHistory();
        const entity = buildOrEntity?.call
            ? buildOrEntity()
            : buildOrEntity;
        this.list().unshift(entity);
        options.afterInsert?.(entity, before);
        this.saveDraft({ autoName: options.autoName ?? this.defaultAutoName });
        options.onInserted?.(entity);
        return entity;
    }

    /** Records history, runs removal logic, refreshes views, saves draft and notifies. */
    Remove(applyRemove, options = {})
    {
        this.pushHistory();
        const result = applyRemove();
        options.afterRemove?.(result);
        this.saveDraft({ autoName: options.autoName ?? this.defaultAutoName });
        options.onRemoved?.(result);
        return result;
    }

    /** Parses raw override inputs through this entity's StudioSettings rules. */
    ReadOverride(rawValues)
    {
        return ReadNumberFields(rawValues, this.overrideRules());
    }

    /** Writes or clears the scoring override on both the overrides map and optional entity field. */
    WriteOverrideOn(entity, override)
    {
        const key = entity[this.keyField];
        const field = this.entityOverrideField;
        if (!override)
        {
            if (field)
            {
                delete entity[field];
            }
            const map = this.overridesMap(false);
            if (map)
            {
                delete map[key];
            }
            return;
        }
        if (field)
        {
            entity[field] = override;
        }
        const map = this.overridesMap(true);
        map[key] = override;
    }

    /** Applies or clears (with null) the scoring override on the selected entity. */
    ApplyOverride(override, options = {})
    {
        const entity = this.Selected();
        if (!entity)
        {
            return null;
        }
        if (this.overrideThroughEdit)
        {
            return this.Edit(target => this.WriteOverrideOn(target, override), options);
        }
        this.pushHistory();
        this.WriteOverrideOn(entity, override);
        this.renderAfterOverride(entity, options);
        this.saveDraft({ autoName: this.overrideAutoName });
        return entity;
    }

    afterEdit()
    {
    }

    renderAfterEdit()
    {
    }

    afterLiveEdit()
    {
    }

    renderAfterOverride()
    {
    }
}
