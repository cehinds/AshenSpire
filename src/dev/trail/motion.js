import { cardCutoutUrl } from '../../ui/layeredCardArt.js';
import { reducedMotionRequested } from '../../ui/motion.js';
import trailConfig from './trailConfig.json' with { type: 'json' };

const { motion: cfg, empty, space } = trailConfig;
const DEDUP_KINDS = new Set(cfg.dedupKinds);

// Receive committed beats from the same timeline that moves the character sprites.
export function WatchRoad(app, data, combat, state)
{
    const stop = state && data.route.find(row => row.id === state.visit);
    const root = app.querySelector(cfg.combatSelector);
    root.classList.add(cfg.roadFightClass);
    if (state) root.dataset.bellRoad = cfg.trueText;
    const ribbon = document.createElement(cfg.asideTag);
    ribbon.className = cfg.ribbonClass;
    const info = document.createElement(cfg.spanTag);
    const names = stop ? stop.foes.map(id => data.enemies[id].name).join(cfg.dotSep) : empty;
    if (stop) info.title = stop.foes.map(id => data.enemies[id].hint).join(space);
    ribbon.append(info);
    root.append(ribbon);
    const badges = new Map();
    const definitions = new Map([...data.cards, ...data.heroCards].map(card => [card.id, card]));
    const { effects, text } = data;
    function update()
    {
        const toll = stop ? combat.enemies.some(e => e.alive && data.enemies[e.enemyId]?.artId &&
            (e.pendingMove || e.intent?.moveId === data.enemies[e.enemyId].lead)) : combat.enemies.some(e => e.alive && e.pendingMove &&
            e.name === data.campaign.titles.bellKeeper);
        info.textContent = toll ? text.toll : names;
        info.hidden = !info.textContent;
        for (const power of combat.player.powers || [])
        {
            const def = definitions.get(power.cardId);
            if (!def) continue;
            if (!badges.has(power.id))
            {
                const badge = document.createElement(cfg.spanTag);
                badge.className = cfg.powerClass;
                badge.textContent = cfg.powerPrefix + def.name;
                badge.title = text.activate + cfg.dotSep + def.textTemplate;
                badge.tabIndex = 0;
                ribbon.append(badge);
                badges.set(power.id, { badge, fires: null });
            }
            const part = badges.get(power.id);
            const count = [...combat.triggerState].find(([key]) => key.includes(power.id))?.[1].fires || 0;
            if (part.fires !== null && part.fires < count && !reducedMotionRequested())
            {
                part.badge.animate([
                    { color: cfg.pulseFromColor, transform: cfg.pulseFromTransform },
                    { color: cfg.pulseToColor },
                ], effects.length);
            }
            part.fires = count;
        }
    }
    combat.registries.roadBeat = event =>
    {
        update();
        const kind = effects.events[event.type];
        if (!kind || reducedMotionRequested() || document.documentElement.dataset.effects === cfg.effectsOff) return;
        const who = event.targetId || event.sourceId || combat.player.id;
        const actor = who === combat.player.id ? root.querySelector(cfg.playerSelector) :
            [...root.querySelectorAll(cfg.enemySelector)].find(el => el.dataset.eid === who);
        const target = actor?.querySelector(cfg.spriteSelector) || actor;
        // Simultaneous draws and discards share a flash on the same actor.
        if (!target || (DEDUP_KINDS.has(kind) && target.querySelector(cfg.cueClassDotPrefix + kind))) return;
        // An effect is paint only. A direct image inherits the fighter's sizing and lunge.
        const shape = document.createElement(cfg.spanTag);
        const asset = data.art.catalog[cfg.roadPrefix + effects.art[kind]];
        if (!asset) return;
        shape.style.backgroundImage = cfg.urlPrefix + JSON.stringify(cardCutoutUrl(asset.path)) + cfg.urlSuffix;
        shape.setAttribute(cfg.ariaHidden, cfg.trueText);
        shape.className = cfg.cueClassPrefix + kind;
        const duration = effects.length;
        shape.style.animationDuration = duration + cfg.msUnit;
        shape.onanimationend = () => shape.remove();
        target.append(shape);
        setTimeout(() => shape.remove(), duration + effects.step);
    };
    update();
    return () =>
    {
        delete combat.registries.roadBeat;
        delete root.dataset.bellRoad;
        ribbon.remove();
    };
}
