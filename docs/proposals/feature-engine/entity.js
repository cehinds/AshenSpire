// A fighter: one model per feature, built from each feature's JSON. Events and damage go through here.
import { CreateModel } from './featureModel.js';

const DAMAGE_EVENT = 'damageTaken';

export class Entity
{
    constructor(registry, start = {})
    {
        this.registry = registry;
        this.models = {};
        for (const [id, feature] of Object.entries(registry.features))
        {
            this.models[id] = CreateModel(feature.definition.model, start[id]);
        }
    }

    /** Adds stacks to a feature; an off feature ignores it. */
    Apply(featureId, stacks)
    {
        const feature = this.registry.features[featureId];
        if (!feature?.isOn)
        {
            return;
        }
        this.models[featureId].stacks += stacks;
    }

    contextFor(featureId, damage)
    {
        return {
            model: this.models[featureId],
            damage,
            entity: this,
        };
    }

    /** Sends one event to every feature that listens for it. */
    Emit(eventName)
    {
        for (const [id, feature] of Object.entries(this.registry.features))
        {
            feature.Handle(eventName, this.contextFor(id, null));
        }
    }

    /** Runs incoming damage through the damage pipeline stages in their JSON order. */
    TakeDamage(amount)
    {
        const damage = { remaining: amount };
        for (const stage of this.registry.Stages(DAMAGE_EVENT))
        {
            this.registry.features[stage].Handle(DAMAGE_EVENT, this.contextFor(stage, damage));
        }
        return damage;
    }
}
