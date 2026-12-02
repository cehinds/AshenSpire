import { StudioCardChange } from './packCardChanges.js';
import config from './studio/triggerBuilder.json' with { type: 'json' };

function hasChanges(change)
{
    return Object.keys(change.set).length > 0 || change.unset.length > 0;
}

function localCard(services, id)
{
    return services.cards().find((card) => card.id === id);
}

export class TriggerCardBridge
{
    constructor(services)
    {
        this.services = services;
    }

    BeforeSave(owner)
    {
        if (owner.kind !== config.codes.card)
        {
            return null;
        }
        const card = localCard(this.services, owner.id);
        const baseline = this.services.baselineOf(owner.id);
        if (card && hasChanges(StudioCardChange(card, baseline)))
        {
            throw new Error(config.text.dirtyCard);
        }
        return { id: owner.id, card: card ? structuredClone(card) : null };
    }

    AfterSave(owner, catalog, token)
    {
        if (owner.kind !== config.codes.card)
        {
            this.InstallRuntime(catalog);
            this.services.changed();
            return false;
        }
        const projected = catalog.bundle.cards.find((card) => card.id === owner.id);
        if (!projected)
        {
            throw new Error(config.text.cardMissingAfterSave);
        }
        const saved = this.services.normalize(structuredClone(projected));
        const current = localCard(this.services, owner.id);
        const during = current && token?.card ? StudioCardChange(current, token.card) : null;
        const replacement = structuredClone(saved);
        if (during)
        {
            Object.assign(replacement, structuredClone(during.set));
            for (const key of during.unset)
            {
                delete replacement[key];
            }
        }
        replacement._edited = true;
        const cards = this.services.cards();
        const index = cards.findIndex((card) => card.id === owner.id);
        if (index >= 0)
        {
            cards[index] = replacement;
        }
        else
        {
            cards.push(replacement);
        }
        this.services.markSaved({ cards: [saved], removedIds: [] });
        this.services.cardOverride(replacement);
        this.services.changed();
        this.InstallRuntime(catalog);
        return Boolean(during && hasChanges(during));
    }

    InstallRuntime(catalog)
    {
        try
        {
            this.services.installRuntime(catalog.bundle, catalog.profile);
        }
        catch (error)
        {
            throw new Error(config.text.runtimeNeedsReload, { cause: error });
        }
    }
}
