// A fighter: one model per feature, built from each feature's JSON; events and damage run here.
import { CreateModel } from './featureModel.js';

const DAMAGE_EVENT = 'damageTaken';
const NO_DAMAGE = null;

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

    Emit(eventName)
    {
        for (const [id, feature] of Object.entries(this.registry.features))
        {
            feature.Handle(eventName, this.contextFor(id, NO_DAMAGE));
        }
    }

    TakeDamage(amount)
    {
        const damage = {
            remaining: amount,
        };
        for (const stage of this.registry.Stages(DAMAGE_EVENT))
        {
            const context = this.contextFor(stage, damage);
            this.registry.features[stage].Handle(DAMAGE_EVENT, context);
        }
        return damage;
    }
}
