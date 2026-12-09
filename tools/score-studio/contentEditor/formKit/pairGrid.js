// `pairGrid`: a row-by-column table with one editable cell per pair. The field JSON names an
// adapter (rows, read, apply) and the cell editor (a toggle and its sides of parts), so this
// renderer knows nothing about what the rows are or how a cell is stored.
import { FillTemplate } from '../../../../src/model/textTemplate.js';
import compConfig from '../../studio/kit/components/components.json' with { type: 'json' };
import { DomEvent, DomTag } from '../../studio/kit/dom.js';
import { Button, El, Option } from '../dom.js';
import { FieldRenderer } from '../fieldRenderer.js';
import { GetFieldValue } from '../fieldPaths.js';
import { KitText } from './fieldChecks.js';
import { ResolvePairGridAdapter } from './pairGridAdapters.js';

const ATTR = compConfig.attrs;
const INPUT_TYPE = compConfig.inputTypes;
const SPACE = compConfig.tokens.space;
const NO_TEXT = compConfig.tokens.empty;
const PART_BUILDERS = Object.freeze({
    select: selectControl,
    number: numberControl,
});

function plainOptions(values)
{
    return values.map((value) => ({
        text: value,
        value,
    }));
}

function partAttributes(request)
{
    return {
        [ATTR.ariaLabel]: request.label,
        [request.attribute]: request.pairKey,
    };
}

function selectControl(request)
{
    const control = El(
        DomTag.Select,
        {
            className: request.classes.select,
            attributes: partAttributes(request),
            on: { [DomEvent.Change]: () => request.onChange(control.value) },
        },
        request.options.map((item) => Option(item.text, item.value)),
    );
    control.value = request.value ?? NO_TEXT;
    return control;
}

function numberControl(request)
{
    const control = El(DomTag.Input, {
        className: request.classes.amount,
        attributes: {
            ...partAttributes(request),
            [ATTR.type]: INPUT_TYPE.number,
            [ATTR.step]: request.step,
        },
        on: { [DomEvent.Change]: () => request.onChange(Number(control.value)) },
    });
    control.value = request.value ?? NO_TEXT;
    return control;
}

function baseOf(field, context)
{
    const source = field.defaultFrom;
    if (!source?.file || !context.root)
    {
        return null;
    }
    return GetFieldValue(context.root(source.file), source.path);
}

export class PairGridRenderer extends FieldRenderer
{
    constructor(ui, registry)
    {
        super(ui, registry);
        this.expandedSides = new Set();
    }

    Control(field, value, context)
    {
        const setup = this.Setup(field, value ?? {}, context);
        const rows = setup.adapter.Rows(setup.value, setup.base);
        const table = El(DomTag.Table, { className: setup.classes.table }, [
            this.HeaderRow(rows, setup),
            El(DomTag.TableBody, {}, rows.map((row) => this.BodyRow(row, rows, setup))),
        ]);
        return El(DomTag.Div, { className: setup.classes.wrap }, [table]);
    }

    Setup(field, value, context)
    {
        const setup = {
            ...context.kit.pairGrid,
            field,
            value,
            context,
            base: baseOf(field, context),
            adapter: ResolvePairGridAdapter(field.adapter),
            optionCache: new Map(),
        };
        if (!setup.adapter)
        {
            throw new Error(this.Word(setup, setup.text.unknownAdapter, { name: field.adapter }));
        }
        return setup;
    }

    Word(setup, key, words = {})
    {
        return KitText(setup.context.kit, key, words);
    }

    HeaderRow(rows, setup)
    {
        const { classes, field } = setup;
        const cells = [
            El(DomTag.TableHeaderCell, {
                className: classes.corner,
                text: this.Word(setup, field.cornerKey),
            }),
            ...rows.map((column) => El(DomTag.TableHeaderCell, {
                className: classes.colHead,
                text: column.name,
            })),
        ];
        return El(DomTag.TableHead, {}, [El(DomTag.TableRow, {}, cells)]);
    }

    BodyRow(row, rows, setup)
    {
        const cells = [
            El(DomTag.TableHeaderCell, {
                className: setup.classes.rowHead,
                text: row.name,
            }),
            ...rows.map((column) => this.GridCell(row, column, setup)),
        ];
        return El(DomTag.TableRow, {}, cells);
    }

    GridCell(row, column, setup)
    {
        const { classes, field, adapter } = setup;
        if (field.diagonal && row.id === column.id)
        {
            return El(DomTag.TableCell, {
                className: classes.diagonal,
                text: this.Word(setup, field.diagonal.labelKey),
            });
        }
        const pairKey = adapter.PairKey(row.id, column.id);
        const cell = adapter.ReadCell(setup.value, row.id, column.id, setup.base);
        const shared = {
            cell,
            pairKey,
            setup,
            commit: (patch) => this.Commit(row, column, cell, patch, setup),
        };
        const children = [this.ToggleLabel(row, column, shared)];
        if (cell[field.toggle.cellKey])
        {
            children.push(...field.sides.map((side) => this.SideBlock(side, shared)));
        }
        const cellClass = cell[field.toggle.cellKey]
            ? [classes.cell, classes.active].join(SPACE)
            : classes.cell;
        return El(
            DomTag.TableCell,
            {
                className: cellClass,
                attributes: { [setup.attributes.pair]: pairKey },
            },
            children,
        );
    }

    Commit(row, column, cell, patch, setup)
    {
        const updated = setup.adapter.ApplyCell(
            setup.value,
            row.id,
            column.id,
            {
                ...cell,
                ...patch,
            },
            setup.base,
        );
        setup.context.onChange(updated);
        setup.context.refresh();
    }

    ToggleLabel(row, column, { cell, pairKey, setup, commit })
    {
        const { toggle } = setup.field;
        const label = [
            row.name,
            this.Word(setup, toggle.labelKey),
            column.name,
        ].join(SPACE);
        const box = El(DomTag.Input, {
            className: setup.classes.check,
            attributes: {
                [ATTR.type]: INPUT_TYPE.checkbox,
                [ATTR.ariaLabel]: label,
                [this.KeyedAttribute(setup, toggle.dataKey)]: pairKey,
            },
            on: { [DomEvent.Change]: () => commit({ [toggle.cellKey]: box.checked }) },
        });
        box.checked = Boolean(cell[toggle.cellKey]);
        // Checkbox only, full sentence on hover: keeps every column inside the inspector.
        return El(
            DomTag.Label,
            {
                className: setup.classes.toggleLabel,
                attributes: { [ATTR.title]: label },
            },
            [box],
        );
    }

    KeyedAttribute(setup, key)
    {
        return FillTemplate(setup.attributes.keyed, { key });
    }

    SideBlock(side, shared)
    {
        return side.optional
            ? this.OptionalSide(side, shared)
            : this.SideControls(side, shared);
    }

    // The controls of one side, each part shown unless its showWhen rule hides it.
    SideControls(side, shared)
    {
        const { cell, setup } = shared;
        const specs = setup.field.partSets[side.partSet]
            .filter((spec) => this.IsPartShown(side, spec, cell, setup));
        const parts = specs.map((spec) => this.PartControl(side, spec, shared));
        return El(DomTag.Div, { className: setup.classes.controls }, parts);
    }

    IsPartShown(side, spec, cell, setup)
    {
        if (!spec.showWhen)
        {
            return true;
        }
        const watched = setup.adapter.PartKey(side.id, spec.showWhen.part);
        return cell[watched] === spec.showWhen.equals;
    }

    PartControl(side, spec, { cell, pairKey, setup, commit })
    {
        const partKey = setup.adapter.PartKey(side.id, spec.part);
        const marksSide = side.optional
            ? { [side.optional.cellKey]: true }
            : {};
        return PART_BUILDERS[spec.control]({
            classes: setup.classes,
            step: setup.numberStep,
            options: this.OptionsFor(spec, setup),
            value: cell[partKey],
            label: this.Word(setup, spec.labelKey),
            attribute: FillTemplate(setup.attributes.part, {
                side: side.id,
                part: spec.part,
            }),
            pairKey,
            onChange: (next) => commit({
                ...marksSide,
                [partKey]: next,
            }),
        });
    }

    // A source is a list in the field, or a file the context lists; the blank choice is optional.
    OptionsFor(spec, setup)
    {
        if (setup.optionCache.has(spec))
        {
            return setup.optionCache.get(spec);
        }
        const source = setup.field[spec.optionsFrom];
        const items = Array.isArray(source)
            ? source
            : setup.context.options(source);
        const blank = spec.blankOption
            ? [{
                text: this.Word(setup, setup.text.emptyChoice),
                value: NO_TEXT,
            }]
            : [];
        const options = [...blank, ...plainOptions(items)];
        setup.optionCache.set(spec, options);
        return options;
    }

    OptionalSide(side, shared)
    {
        const { cell, pairKey, setup, commit } = shared;
        const { optional } = side;
        const sideKey = [pairKey, side.id].join(SPACE);
        const expanded = Boolean(cell[optional.cellKey]) || this.expandedSides.has(sideKey);
        const toggle = Button(
            this.Word(setup, optional.labelKey),
            setup.classes.optionalToggle,
            () => this.ToggleSide(sideKey, expanded, optional, commit),
        );
        toggle.setAttribute(this.KeyedAttribute(setup, optional.dataKey), pairKey);
        toggle.setAttribute(ATTR.ariaExpanded, String(expanded));
        const parts = [toggle];
        if (expanded)
        {
            parts.push(this.SideControls(side, shared));
        }
        return El(DomTag.Div, { className: setup.classes.optionalBlock }, parts);
    }

    ToggleSide(sideKey, wasExpanded, optional, commit)
    {
        if (wasExpanded)
        {
            this.expandedSides.delete(sideKey);
        }
        else
        {
            this.expandedSides.add(sideKey);
        }
        commit({ [optional.cellKey]: !wasExpanded });
    }
}
