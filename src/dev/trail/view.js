import { alternativeArtUrl } from '../../ui/alternativeArt.js';
import { mountMap, releaseMapScreen } from '../../ui/screens/map.js';
import { cardArtLayersHtml } from '../../ui/cardArtLayers.js';
import { cardCutoutUrl } from '../../ui/layeredCardArt.js';
import { renderCard, staticTokens } from '../../ui/components/card.js';
import { RoadMap } from './map.js';
import { WatchRoad } from './motion.js';
import trailConfig from './trailConfig.json' with { type: 'json' };

export { WatchRoad };

const { actions, empty, space, view: cfg } = trailConfig;
const { tags, classes } = cfg;

function put(parent, tag, name, label)
{
    const el = document.createElement(tag);
    el.className = name;
    if (label !== undefined) el.textContent = label;
    parent.append(el);
    return el;
}

function button(parent, label, click, css = empty)
{
    const el = put(parent, tags.button, css, label);
    el.type = cfg.buttonType;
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
    const root = document.createElement(tags.main);
    root.className = classes.road;
    const background = path => cfg.bgPrefix + new URL(alternativeArtUrl(path), document.baseURI).href + cfg.bgSuffix;
    const backdrop = rules.mapArt.replace(/-1-landmark/, cfg.backdropSuffix);
    const ground = rules.mapArt.replace(/-1-landmark/, cfg.groundSuffix);
    root.style.setProperty(cfg.wealdVar, [ground, rules.mapArt, backdrop].map(background).join(cfg.comma));
    const deck = [...rules.openingDeck, ...state.extra];
    app.replaceChildren(root);
    const top = put(root, tags.header, classes.head);
    const brand = put(top, tags.div, classes.brand);
    put(brand, tags.small, empty, rules.tuning);
    put(brand, tags.h1, empty, rules.title);
    const stats = put(top, tags.div, classes.stats);
    for (const [label, value] of [
        [cfg.heart, state.hp + cfg.slashSep + state.max],
        [t.level, state.rank + 1],
        [rules.xp, state.xp + (rules.thresholds[state.rank] && !due ? cfg.slashSep + rules.thresholds[state.rank] : empty)],
        [t.cinders, state.coins],
    ])
    {
        const stat = put(stats, tags.span, empty);
        put(stat, tags.small, empty, label);
        put(stat, tags.b, empty, value);
    }
    button(top, t.deck + cfg.midDotSep + deck.length, journal, classes.book);
    const body = put(root, tags.div, classes.body);
    if (volatile) put(root, tags.p, classes.alert, t.noSave);
    const foot = put(root, tags.footer, classes.foot);
    put(foot, tags.span, empty, state.seed + cfg.wideSlashSep + t.theme);
    button(foot, t.study, () => study(data.cards.map(c => c.id)));
    button(foot, t.gallery, () =>
    {
        const sheet = modal(t.library);
        const list = put(sheet, tags.div, classes.relics);
        for (const row of Object.values(data.art.catalog))
        {
            const figure = put(list, tags.figure, empty);
            const image = put(figure, tags.img, empty);
            image.src = cardCutoutUrl(row.path);
            image.alt = row.label;
            put(figure, tags.figcaption, empty, row.label);
        }
    });
    button(foot, t.replay, () =>
    {
        if (confirm(t.old)) decide(actions.reset);
    });
    function item(id) { return scoped.cards.get(id); }
    function option(parent, id, title, callback, caption)
    {
        const row = put(parent, tags.div, classes.option);
        const meta = put(row, tags.div, classes.meta);
        const plate = scoped.roadArt(item(id));
        if (plate)
        {
            const figure = put(meta, tags.span, classes.mini);
            put(figure, tags.img, empty).src = cardCutoutUrl(plate.path);
            figure.insertAdjacentHTML(cfg.insertEnd, cardArtLayersHtml(plate));
        }
        const copy = put(meta, tags.div, empty);
        button(copy, item(id).name + cfg.infoSuffix, () => study([id]), classes.link);
        const tokens = staticTokens(item(id), scoped);
        const body = item(id).textTemplate.replace(/\{(\w+)\}/g, (_, name) => tokens[name] ?? name);
        put(copy, tags.p, empty, caption || body);
        if (callback) button(row, title, callback, classes.choose);
        else put(row, tags.small, empty, title);
    }
    function equipment(parent, id)
    {
        const def = data.gear.find(g => g.id === id);
        const worn = id === state.worn;
        const row = put(parent, tags.div, classes.option + space + def.rarity);
        const meta = put(row, tags.div, classes.meta);
        put(meta, tags.img, classes.gear).src = cardCutoutUrl(data.art.catalog[cfg.roadPrefix + id].path);
        const copy = put(meta, tags.div, empty);
        put(copy, tags.b, empty, data.art.suits[def.rarity] + cfg.tripleSpace + def.name);
        put(copy, tags.p, empty, t.flat + cfg.wideDotSep + Object.entries(def.bonus)
            .map(([key, amount]) => cfg.plus + amount + space + t.bonuses[key]).join(cfg.wideSlashSep));
        button(row, worn ? t.remove : t.wear, () => decide(actions.wear, worn ? null : id), worn ? empty : classes.choose);
    }
    function modal(title)
    {
        if (!root.isConnected) app.append(root);
        const sheet = put(root, tags.dialog, classes.dialog);
        sheet.onkeydown = event => event.stopPropagation();
        const head = put(sheet, tags.header, classes.head);
        put(head, tags.h2, empty, title);
        button(head, t.exit, () => sheet.close());
        sheet.onclose = () => sheet.remove();
        sheet.showModal();
        return sheet;
    }
    function study(ids)
    {
        const box = put(modal(t.preview), tags.div, classes.gallery);
        for (const id of ids)
        {
            const ref = { cardId: id, upgraded: false };
            const card = renderCard(scoped, ref, { level: cfg.inspectLevel, interactive: false });
            const slot = put(box, tags.div, classes.card);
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
            put(sheet, tags.p, classes.progress, t.level + space + (state.rank + 1) + cfg.wideDotSep + state.xp + space + rules.xp);
            if (volatile) put(sheet, tags.p, classes.alert, t.noSave);
        }
        const grid = put(sheet, tags.div, classes.inventory);
        const left = put(grid, tags.div, empty);
        put(left, tags.h3, empty, t.deck);
        for (const id of new Set(deck))
        {
            const count = deck.filter(card => card === id).length;
            button(left, count + cfg.timesSep + item(id).name, () => study([id]), classes.link);
        }
        const right = put(grid, tags.div, empty);
        put(right, tags.h3, empty, t.gear);
        if (!state.gear.length) put(right, tags.p, empty, t.noGear);
        for (const id of state.gear) equipment(right, id);
        if (state.reserve.length) put(right, tags.h3, empty, t.side);
        for (const id of state.reserve) option(right, id, t.add, () => decide(actions.take, id));
        for (const grant of state.receipts)
        {
            const stop = route.find(node => node.id === grant.node);
            put(right, tags.p, empty, stop.name + cfg.medDotPlusSep + grant.coins + space + rules.currency + cfg.medDotPlusSep + grant.xp + space + rules.xp);
        }
    }
    function sheet(label, title)
    {
        const box = put(body, tags.section, classes.sheet);
        put(box, tags.small, empty, label);
        put(box, tags.h2, empty, title);
        return box;
    }
    if (lost)
    {
        const pane = sheet(camp.name, t.danger);
        button(pane, t.retry, () => decide(actions.retry), classes.main);
        return;
    }
    if (receipt)
    {
        const stop = route.find(node => node.id === receipt.node);
        const pane = sheet(t.win + cfg.wideSlashSep + stop.name, cfg.plus + receipt.coins + space + rules.currency + cfg.wideDotSep + cfg.plus + receipt.xp + space + rules.xp);
        if (receipt.gear) equipment(pane, receipt.gear);
        if (receipt.card)
        {
            const held = state.reserve.includes(receipt.card);
            put(pane, tags.small, empty, t.source + cfg.wideSlashSep + data.enemies[receipt.source].name);
            option(pane, receipt.card, held ? t.add : t.kept, held ? () => decide(actions.take, receipt.card) : null);
        }
        if (due)
        {
            put(pane, tags.h3, empty, t.rank + cfg.wideSlashSep + t.learn);
            for (const id of rules.choices.filter(card => !state.extra.includes(card)))
            {
                option(pane, id, t.choose, () => decide(actions.level, id), rules.builds[id]);
            }
        }
        else button(pane, end ? t.finish : t.next, () => decide(actions.leave), classes.main);
        return;
    }
    if (camp)
    {
        const pane = sheet(t.labels[camp.tier], camp.name);
        put(pane, tags.p, empty, t.camp);
        for (const id of rules.refine)
        {
            const label = state.upgrade === id ? t.bought : t.refine + cfg.wideDotSep + rules.shopCost + space + rules.currency;
            if (state.upgrade && state.upgrade !== id) continue;
            option(pane, id, label, state.upgrade || state.coins < rules.shopCost ? null : () => decide(actions.refine, id),
                t.full + cfg.wideDotSep + cfg.plus + rules.refineBonus + space + item(id).effects[0].op);
        }
        button(pane, t.free + cfg.plusSpacePrefix + rules.campHeal + cfg.heartSuffix, () => decide(actions.leave), classes.main);
        return;
    }
    if (end)
    {
        const pane = sheet(t.finish, t.done);
        put(pane, tags.p, empty, state.path.map(id => route.find(node => node.id === id).name).join(cfg.arrowSep));
        button(pane, t.practice, () => decide(actions.practice), classes.main);
        put(pane, tags.p, empty, t.help);
        button(pane, t.journal, journal, classes.link);
        return;
    }
    const mapAdapter = RoadMap(data, state, scoped.seats.get(cfg.seatId).name);
    const { graph, current, path, reachable } = mapAdapter;
    const snapshot = {
        ...run, seedString: state.seed, mapGraph: graph, mapNodeId: current, path,
        hp: state.hp, maxHp: state.max, cinders: state.coins,
        deck: deck.map((cardId, index) => ({ instanceId: rules.prefix + index, cardId, upgraded: false })),
    };
    root.replaceChildren();
    root.classList.add(classes.dialogHost);
    mountMap(app, {
        ...mapControls, registries: scoped, run: snapshot, mapAdapter,
        selectedId: reachable.length === 1 ? reachable[0] : null,
        onArmoury: journal,
        onSave: () => persist(),
        onPick(id)
        {
            releaseMapScreen();
            decide(actions.enter, id);
        },
    });
}
