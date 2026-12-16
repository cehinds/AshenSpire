import { alternativeArtUrl } from '../../ui/alternativeArt.js';
import { mountMap, releaseMapScreen } from '../../ui/screens/map.js';
import { cardArtLayersHtml } from '../../ui/cardArtLayers.js';
import { cardCutoutUrl } from '../../ui/layeredCardArt.js';
import { renderCard, staticTokens } from '../../ui/components/card.js';
import { RoadMap } from './map.js';
import { WatchRoad } from './motion.js';

export { WatchRoad };

function put(parent, tag, name, label)
{
    const el = document.createElement(tag);
    el.className = name;
    if (label !== undefined) el.textContent = label;
    parent.append(el);
    return el;
}

function button(parent, label, click, css = '')
{
    const el = put(parent, 'button', css, label);
    el.type = 'button';
    el.onclick = click;
    return el;
}

export function PaintRoad({ app, data, state, scoped, decide, lost, volatile, run, mapControls, persist })
{
    releaseMapScreen();
    const { rules, text: t, route } = data;
    const receipt = state.pending;
    const camp = route.find(row => row.id === state.visit);
    const end = state.path.at(-1) === route.at(-1).id;
    const due = state.xp >= rules.thresholds[state.rank];
    const root = document.createElement('main');
    root.className = 'road';
    const background = path => 'url("' + new URL(alternativeArtUrl(path), document.baseURI).href + '") center/cover';
    const backdrop = rules.mapArt.replace(/-1-landmark/, '-far');
    const ground = rules.mapArt.replace(/-1-landmark/, '-ground');
    root.style.setProperty('--weald', [ground, rules.mapArt, backdrop].map(background).join(','));
    const deck = [...rules.openingDeck, ...state.extra];
    app.replaceChildren(root);
    const top = put(root, 'header', 'rd-head');
    const brand = put(top, 'div', 'rd-brand');
    put(brand, 'small', '', rules.tuning);
    put(brand, 'h1', '', rules.title);
    const stats = put(top, 'div', 'rd-stats');
    for (const [label, value] of [
        ['♥', state.hp + ' / ' + state.max],
        [t.level, state.rank + 1],
        [rules.xp, state.xp + (rules.thresholds[state.rank] && !due ? ' / ' + rules.thresholds[state.rank] : '')],
        [t.cinders, state.coins],
    ])
    {
        const stat = put(stats, 'span', '');
        put(stat, 'small', '', label);
        put(stat, 'b', '', value);
    }
    button(top, t.deck + ' · ' + deck.length, journal, 'book');
    const body = put(root, 'div', 'rd-body');
    if (volatile) put(root, 'p', 'rd-alert', t.noSave);
    const foot = put(root, 'footer', 'rd-foot');
    put(foot, 'span', '', state.seed + '   /   ' + t.theme);
    button(foot, t.study, () => study(data.cards.map(c => c.id)));
    button(foot, t.gallery, () =>
    {
        const sheet = modal(t.library);
        const list = put(sheet, 'div', 'rd-relics');
        for (const row of Object.values(data.art.catalog))
        {
            const figure = put(list, 'figure', '');
            const image = put(figure, 'img', '');
            image.src = cardCutoutUrl(row.path);
            image.alt = row.label;
            put(figure, 'figcaption', '', row.label);
        }
    });
    button(foot, t.replay, () =>
    {
        if (confirm(t.old)) decide('reset');
    });
    function item(id) { return scoped.cards.get(id); }
    function option(parent, id, title, callback, caption)
    {
        const row = put(parent, 'div', 'rd-option');
        const meta = put(row, 'div', 'rd-meta');
        const plate = scoped.roadArt(item(id));
        if (plate)
        {
            const figure = put(meta, 'span', 'rd-mini');
            put(figure, 'img', '').src = cardCutoutUrl(plate.path);
            figure.insertAdjacentHTML('beforeend', cardArtLayersHtml(plate));
        }
        const copy = put(meta, 'div', '');
        button(copy, item(id).name + '  ⓘ', () => study([id]), 'rd-link');
        const tokens = staticTokens(item(id), scoped);
        const body = item(id).textTemplate.replace(/\{(\w+)\}/g, (_, name) => tokens[name] ?? name);
        put(copy, 'p', '', caption || body);
        if (callback) button(row, title, callback, 'choose');
        else put(row, 'small', '', title);
    }
    function equipment(parent, id)
    {
        const def = data.gear.find(g => g.id === id);
        const worn = id === state.worn;
        const row = put(parent, 'div', 'rd-option ' + def.rarity);
        const meta = put(row, 'div', 'rd-meta');
        put(meta, 'img', 'rd-gear').src = cardCutoutUrl(data.art.catalog['road.' + id].path);
        const copy = put(meta, 'div', '');
        put(copy, 'b', '', data.art.suits[def.rarity] + '   ' + def.name);
        put(copy, 'p', '', t.flat + '   ·   ' + Object.entries(def.bonus)
            .map(([key, amount]) => '+' + amount + ' ' + t.bonuses[key]).join('   /   '));
        button(row, worn ? t.remove : t.wear, () => decide('wear', worn ? null : id), worn ? '' : 'choose');
    }
    function modal(title)
    {
        if (!root.isConnected) app.append(root);
        const sheet = put(root, 'dialog', 'rd-dialog');
        sheet.onkeydown = event => event.stopPropagation();
        const head = put(sheet, 'header', 'rd-head');
        put(head, 'h2', '', title);
        button(head, t.exit, () => sheet.close());
        sheet.onclose = () => sheet.remove();
        sheet.showModal();
        return sheet;
    }
    function study(ids)
    {
        const box = put(modal(t.preview), 'div', 'rd-gallery');
        for (const id of ids)
        {
            const ref = { cardId: id, upgraded: false };
            const card = renderCard(scoped, ref, { level: 'inspect', interactive: false });
            const slot = put(box, 'div', 'rd-card');
            slot.append(card);
            slot.title = item(id).name;
        }
    }
    function journal()
    {
        const sheet = modal(t.journal);
        if (!foot.isConnected)
        {
            sheet.append(foot);
            put(sheet, 'p', 'rd-progress', t.level + ' ' + (state.rank + 1) + '   ·   ' + state.xp + ' ' + rules.xp);
            if (volatile) put(sheet, 'p', 'rd-alert', t.noSave);
        }
        const grid = put(sheet, 'div', 'rd-inventory');
        const left = put(grid, 'div', '');
        put(left, 'h3', '', t.deck);
        for (const id of new Set(deck))
        {
            const count = deck.filter(card => card === id).length;
            button(left, count + ' ×  ' + item(id).name, () => study([id]), 'rd-link');
        }
        const right = put(grid, 'div', '');
        put(right, 'h3', '', t.gear);
        if (!state.gear.length) put(right, 'p', '', t.noGear);
        for (const id of state.gear) equipment(right, id);
        if (state.reserve.length) put(right, 'h3', '', t.side);
        for (const id of state.reserve) option(right, id, t.add, () => decide('take', id));
        for (const grant of state.receipts)
        {
            const stop = route.find(node => node.id === grant.node);
            put(right, 'p', '', stop.name + '  ·  +' + grant.coins + ' ' + rules.currency + '  ·  +' + grant.xp + ' ' + rules.xp);
        }
    }
    function sheet(label, title)
    {
        const box = put(body, 'section', 'rd-sheet');
        put(box, 'small', '', label);
        put(box, 'h2', '', title);
        return box;
    }
    if (lost)
    {
        const pane = sheet(camp.name, t.danger);
        button(pane, t.retry, () => decide('retry'), 'rd-main');
        return;
    }
    if (receipt)
    {
        const stop = route.find(node => node.id === receipt.node);
        const pane = sheet(t.win + '   /   ' + stop.name, '+' + receipt.coins + ' ' + rules.currency + '   ·   +' + receipt.xp + ' ' + rules.xp);
        if (receipt.gear) equipment(pane, receipt.gear);
        if (receipt.card)
        {
            const held = state.reserve.includes(receipt.card);
            put(pane, 'small', '', t.source + '   /   ' + data.enemies[receipt.source].name);
            option(pane, receipt.card, held ? t.add : t.kept, held ? () => decide('take', receipt.card) : null);
        }
        if (due)
        {
            put(pane, 'h3', '', t.rank + '   /   ' + t.learn);
            for (const id of rules.choices.filter(card => !state.extra.includes(card)))
            {
                option(pane, id, t.choose, () => decide('level', id), rules.builds[id]);
            }
        }
        else button(pane, end ? t.finish : t.next, () => decide('leave'), 'rd-main');
        return;
    }
    if (camp)
    {
        const pane = sheet(t.labels[camp.tier], camp.name);
        put(pane, 'p', '', t.camp);
        for (const id of rules.refine)
        {
            const label = state.upgrade === id ? t.bought : t.refine + '   ·   ' + rules.shopCost + ' ' + rules.currency;
            if (state.upgrade && state.upgrade !== id) continue;
            option(pane, id, label, state.upgrade || state.coins < rules.shopCost ? null : () => decide('refine', id),
                t.full + '   ·   +' + rules.refineBonus + ' ' + item(id).effects[0].op);
        }
        button(pane, t.free + '  +' + rules.campHeal + ' ♥', () => decide('leave'), 'rd-main');
        return;
    }
    if (end)
    {
        const pane = sheet(t.finish, t.done);
        put(pane, 'p', '', state.path.map(id => route.find(node => node.id === id).name).join('   →   '));
        button(pane, t.practice, () => decide('practice'), 'rd-main');
        put(pane, 'p', '', t.help);
        button(pane, t.journal, journal, 'rd-link');
        return;
    }
    const mapAdapter = RoadMap(data, state, scoped.seats.get('marches').name);
    const { graph, current, path, reachable } = mapAdapter;
    const snapshot = {
        ...run, seedString: state.seed, mapGraph: graph, mapNodeId: current, path,
        hp: state.hp, maxHp: state.max, cinders: state.coins,
        deck: deck.map((cardId, index) => ({ instanceId: rules.prefix + index, cardId, upgraded: false })),
    };
    root.replaceChildren();
    root.classList.add('rd-dialog-host');
    mountMap(app, {
        ...mapControls, registries: scoped, run: snapshot, mapAdapter,
        selectedId: reachable.length === 1 ? reachable[0] : null,
        onArmoury: journal,
        onSave: () => persist(),
        onPick(id)
        {
            releaseMapScreen();
            decide('enter', id);
        },
    });
}
