// Plays one hit reaction on the preview page's figures: the game's own resolver turns the rules
// into a reaction, and the game's own fx runtime (animateEvents) plays it, so what Score Studio
// shows is what the combat screen does. The rules are passed in, so unsaved edits play too.
import config from './recipient-effects-hit-reaction.json' with { type: 'json' };

const { hit: defaults, answer } = config;

function loadStylesheet()
{
    const marker = document.head.querySelector(config.markerSelector);
    if (marker)
    {
        return Promise.resolve();
    }
    const link = document.createElement(config.linkTag);
    link.rel = config.styleRel;
    link.href = import.meta.resolve(config.stylesheet);
    link.dataset[config.styleMarker] = '';
    document.head.append(link);
    return new Promise((resolve) =>
    {
        for (const name of config.loadEvents)
        {
            link.addEventListener(name, resolve, { once: true });
        }
    });
}

function damageEvent(hit, catalog)
{
    const isPlayer = hit.recipient === hit.playerId;
    return {
        type: catalog.vocab.hitEvent,
        sourceId: hit.attacker,
        targetId: hit.recipient,
        amount: hit.hpLost,
        hpRemoved: hit.hpLost,
        blocked: hit.blocked,
        targetBroken: hit.crit,
        damageType: hit.damageType || undefined,
        palette: hit.palette || undefined,
        targetPlayerId: isPlayer
            ? hit.recipient
            : undefined,
    };
}

function reactionOf(hit, rules, catalog, gates)
{
    const { sides, hitEvent } = catalog.vocab;
    const event = gates.ReactionEvent({
        event: hitEvent,
        side: hit.recipient === hit.playerId
            ? sides.player
            : sides.enemy,
        hp: hit.hpLost,
        maxHp: hit.maxHp,
        crit: hit.crit,
        blocked: hit.blocked > 0,
        palette: hit.palette || undefined,
        damageType: hit.damageType || undefined,
    });
    const resolved = gates.ResolveReaction(event, rules, catalog);
    return gates.WithoutGatedKinds(resolved, catalog, gates.GateIsOn);
}

let audioConnected = false;

// The same wiring main.js does at boot, once, so a Sound block is heard in the preview.
function connectAudio(audioModule, sfxModule)
{
    if (audioConnected)
    {
        return;
    }
    audioConnected = true;
    sfxModule.ConnectSfxSink(audioModule.initAudio({}));
}

async function loadRuntime()
{
    const [fx, gates, model, content, audioModule, sfxModule] = await Promise.all([
        import('../src/ui/fx.js'),
        import('../src/ui/hitReactionGates.js'),
        import('../src/model/hitReaction.js'),
        import('../src/content/hitReactions.js'),
        import('../src/ui/audio.js'),
        import('../src/ui/sfx.js'),
    ]);
    connectAudio(audioModule, sfxModule);
    return {
        animateEvents: fx.animateEvents,
        GateIsOn: gates.GateIsOn,
        ReactionEvent: model.ReactionEvent,
        ResolveReaction: model.ResolveReaction,
        WithoutGatedKinds: model.WithoutGatedKinds,
        catalog: content.HIT_REACTION_CATALOG,
    };
}

/**
 * CreateHitReactionPlayer({ stage, layer, actors }) → playHitReaction(rules, hit?, catalog?)
 * Plays the reaction `rules` give a hit on the figure named by `hit.recipient`, with the
 * combat stylesheet loaded; resolves with { ms, played, gated } once the runtime has run it.
 */
export function CreateHitReactionPlayer({ stage, layer, actors })
{
    return async function playHitReaction(rules, hit = {}, catalogDraft = null)
    {
        const [runtime] = await Promise.all([
            loadRuntime(),
            loadStylesheet(),
        ]);
        const catalog = catalogDraft ?? runtime.catalog;
        const shown = {
            ...defaults,
            ...hit,
        };
        const reaction = reactionOf(shown, rules, catalog, {
            ...runtime,
            ReactionEvent: runtime.ReactionEvent,
        });
        const context = {
            layer,
            combatEl: stage,
            anchorFor: (id) => actors[id]?.sprite,
            maxHpFor: () => shown.maxHp,
            figureAnimations: false,
            reactionOverride: () => reaction,
            holdReaction: true,
        };
        await new Promise((done) =>
        {
            runtime.animateEvents([damageEvent(shown, catalog)], context, done);
        });
        await new Promise((resolve) => setTimeout(resolve, config.settleMs));
        return {
            ms: reaction.ms,
            [answer.played]: Object.keys(reaction.blocks),
            gated: Object.keys(reaction.gated ?? {}),
        };
    };
}
