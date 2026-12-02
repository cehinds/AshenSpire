// `tagArt`: one line per tag of an object field, each a tag chip picker, an art asset picker with
// a thumbnail, and a remove button. Tags come from the field's `tagGroups`, shown by display name.
import { Option, El } from '../dom.js';
import { FieldRenderer } from '../fieldRenderer.js';
import { KitText } from './fieldChecks.js';
import { METADATA_KEY_PREFIX } from '../../../../src/content/noteKeys.js';
import { layeredCardArtCatalog } from '../../../../src/content/layeredCardArt.generated.js';
import { StatusSymbolAssets } from '../../../../src/ui/cardStatusSymbols.js';
import { cardCutoutUrl } from '../../../../src/ui/layeredCardArt.js';

const SELECT_TAG = 'select';
const GROUP_TAG = 'optgroup';
const IMAGE_TAG = 'img';
const ROW_TAG = 'div';
const COLOR_PREFIX = '#';
const LABEL_ATTRIBUTE = 'label';
const ARIA_LABEL_ATTRIBUTE = 'aria-label';
const CHANGE_EVENT = 'change';
const NO_TEXT = '';

function isObject(value)
{
    return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function isExcluded(item, group)
{
    const parent = String(item?.parentId ?? NO_TEXT);
    return (group.excludeParents || []).includes(parent);
}

// One tag the picker can offer: its id, display name and the node colour and glyph, if any.
function tagOption(entry, group)
{
    const item = entry.item || {};
    const name = item[group.labelKey || 'id'] || entry.value;
    return {
        id: entry.value,
        name: [
            item[group.glyphKey] || NO_TEXT,
            name,
        ].filter(Boolean).join(' '),
        color: item[group.colorKey] || NO_TEXT,
    };
}

/** The picker's groups: { label, options: [{ id, name, color }] }, in the field's order. */
export function TagGroups(field, context)
{
    return (field.tagGroups || []).map((group) =>
    {
        const entries = context.items(group.source).filter((entry) =>
        {
            return !isExcluded(entry.item, group);
        });
        return {
            label: group.label,
            options: entries.map((entry) => tagOption(entry, group)),
        };
    });
}

function optionLookup(groups)
{
    const lookup = new Map();
    for (const group of groups)
    {
        for (const option of group.options)
        {
            lookup.set(option.id, option);
        }
    }
    return lookup;
}

function artAsset(assetId)
{
    return layeredCardArtCatalog.assets[assetId] ?? StatusSymbolAssets[assetId];
}

function assetName(assetId)
{
    return artAsset(assetId)?.name || assetId;
}

function assetThumb(assetId, className)
{
    const asset = artAsset(assetId);
    return El(IMAGE_TAG, {
        className,
        attributes: {
            src: asset
                ? cardCutoutUrl(asset.path)
                : NO_TEXT,
            alt: NO_TEXT,
        },
    });
}

export class TagArtRenderer extends FieldRenderer
{
    Control(field, value, context)
    {
        const current = isObject(value)
            ? value
            : {};
        const groups = TagGroups(field, context);
        const assets = context.options(field.from);
        const rows = Object.keys(current)
            .filter((tag) => !tag.startsWith(METADATA_KEY_PREFIX))
            .map((tag) => this.TagRow({
                tag,
                current,
                groups,
                assets,
                context,
            }));
        return this.RowList(rows, () => this.AddTag(current, groups, assets, context));
    }

    AddTag(current, groups, assets, context)
    {
        const free = groups
            .flatMap((group) => group.options)
            .find((option) => !Object.hasOwn(current, option.id));
        if (!free || !assets.length)
        {
            return;
        }
        this.Change(context, current, () =>
        {
            current[free.id] = assets[0];
        });
    }

    // Changing the tag rebuilds the object so the line keeps its place.
    Retag(current, from, to)
    {
        const entries = Object.entries(current);
        for (const key of Object.keys(current))
        {
            delete current[key];
        }
        for (const [key, assetId] of entries)
        {
            current[key === from ? to : key] = assetId;
        }
    }

    TagRow({ tag, current, groups, assets, context })
    {
        const { classes, text } = context.kit.tagArt;
        const options = optionLookup(groups);
        const chip = this.TagPicker({
            tag,
            current,
            groups,
            options,
            context,
            classes,
            text,
        });
        const assetId = current[tag];
        const picker = this.AssetPicker({
            tag,
            current,
            assets,
            context,
            classes,
        });
        const body = El(ROW_TAG, { className: classes.line }, [
            chip,
            assetThumb(assetId, classes.thumb),
            picker,
        ]);
        return this.Row([body], () =>
        {
            this.Change(context, current, () =>
            {
                delete current[tag];
            });
        });
    }

    TagPicker({ tag, current, groups, options, context, classes, text })
    {
        const select = El(SELECT_TAG, {
            className: classes.chip,
            attributes: {
                [ARIA_LABEL_ATTRIBUTE]: KitText(context.kit, text.tagLabel),
            },
        });
        const shown = options.get(tag);
        select.title = tag;
        if (shown?.color)
        {
            select.style.setProperty(classes.colorVar, `${COLOR_PREFIX}${shown.color}`);
        }
        if (!shown)
        {
            select.append(Option(tag, tag));
        }
        for (const group of groups)
        {
            select.append(this.OptionGroup(group, current, tag));
        }
        select.value = tag;
        select.addEventListener(CHANGE_EVENT, () =>
        {
            this.Change(context, current, () => this.Retag(current, tag, select.value));
        });
        return select;
    }

    // Tags already on another line are left out; the line's own tag always stays.
    OptionGroup(group, current, tag)
    {
        const element = El(GROUP_TAG, { attributes: { [LABEL_ATTRIBUTE]: group.label } });
        for (const option of group.options)
        {
            if (option.id !== tag && Object.hasOwn(current, option.id))
            {
                continue;
            }
            const entry = Option(option.name, option.id);
            entry.title = option.id;
            element.append(entry);
        }
        return element;
    }

    AssetPicker({ tag, current, assets, context, classes })
    {
        const select = El(SELECT_TAG, { className: classes.asset });
        const choices = assets.includes(current[tag])
            ? assets
            : [
                current[tag],
                ...assets,
            ];
        for (const assetId of choices)
        {
            const entry = Option(assetName(assetId), assetId);
            entry.title = assetId;
            select.append(entry);
        }
        select.value = current[tag];
        select.addEventListener(CHANGE_EVENT, () =>
        {
            this.Change(context, current, () =>
            {
                current[tag] = select.value;
            });
        });
        return select;
    }
}
