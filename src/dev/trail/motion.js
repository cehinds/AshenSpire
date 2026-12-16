import { cardCutoutUrl } from '../../ui/layeredCardArt.js';
import { reducedMotionRequested } from '../../ui/motion.js';

// Receive committed beats from the same timeline that moves the character sprites.
export function WatchRoad(app, data, combat, state)
{
    const stop = state && data.route.find(row => row.id === state.visit);
    const root = app.querySelector('.combat');
    root.classList.add('road-fight');
    if (state) root.dataset.bellRoad = 'true';
    const ribbon = document.createElement('aside');
    ribbon.className = 'road-call';
    const info = document.createElement('span');
    const names = stop ? stop.foes.map(id => data.enemies[id].name).join('  ·  ') : '';
    if (stop) info.title = stop.foes.map(id => data.enemies[id].hint).join(' ');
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
                const badge = document.createElement('span');
                badge.className = 'rd-power';
                badge.textContent = '◉   ' + def.name;
                badge.title = text.activate + '  ·  ' + def.textTemplate;
                badge.tabIndex = 0;
                ribbon.append(badge);
                badges.set(power.id, { badge, fires: null });
            }
            const part = badges.get(power.id);
            const count = [...combat.triggerState].find(([key]) => key.includes(power.id))?.[1].fires || 0;
            if (part.fires !== null && part.fires < count && !reducedMotionRequested())
            {
                part.badge.animate([{ color: '#fff', transform: 'scale(1.08)' }, { color: '#93ebdc' }], effects.length);
            }
            part.fires = count;
        }
    }
    combat.registries.roadBeat = event =>
    {
        update();
        const kind = effects.events[event.type];
        if (!kind || reducedMotionRequested() || document.documentElement.dataset.effects === 'off') return;
        const who = event.targetId || event.sourceId || combat.player.id;
        const actor = who === combat.player.id ? root.querySelector('.combatant.player') :
            [...root.querySelectorAll('.combatant.enemy')].find(el => el.dataset.eid === who);
        const target = actor?.querySelector('.sprite') || actor;
        // Simultaneous draws and discards share a flash on the same actor.
        if (!target || ((kind === 'draw' || kind === 'discard') && target.querySelector('.rd-' + kind))) return;
        // An effect is paint only. A direct image inherits the fighter's sizing and lunge.
        const shape = document.createElement('span');
        const asset = data.art.catalog['road.' + effects.art[kind]];
        if (!asset) return;
        shape.style.backgroundImage = 'url(' + JSON.stringify(cardCutoutUrl(asset.path)) + ')';
        shape.setAttribute('aria-hidden', 'true');
        shape.className = 'rd-cue rd-' + kind;
        const duration = effects.length;
        shape.style.animationDuration = duration + 'ms';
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
