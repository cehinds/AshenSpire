// `matchupGrid`: a stance-by-stance matrix editing who beats whom, winner bonus, and optional
// loser penalty directly on triangle.stances, triangle.beats, and triangle.outcomes.
import {
    ApplyMatchupCell,
    GridStances,
    MatchupPairKey,
    ReadMatchupCell,
} from '../../../../src/model/stanceMatchupGrid.js';
import {
    Button,
    El,
    Option,
} from '../dom.js';
import { FieldRenderer } from '../fieldRenderer.js';

const TYPE_STACKS = 'stacks';
const CHECKBOX_TYPE = 'checkbox';
const NUMBER_TYPE = 'number';
const STEP_ANY = 'any';
const CHANGE_EVENT = 'change';
const ARIA_LABEL = 'aria-label';
const ARIA_EXPANDED = 'aria-expanded';
const DATA_PAIR = 'data-matchup-pair';
const DATA_BEATS = 'data-matchup-beats';
const DATA_BONUS_TYPE = 'data-matchup-bonus-type';
const DATA_BONUS_AMOUNT = 'data-matchup-bonus-amount';
const DATA_BONUS_STATUS = 'data-matchup-bonus-status';
const DATA_LOSER_TOGGLE = 'data-matchup-loser-toggle';
const DATA_PENALTY_TYPE = 'data-matchup-penalty-type';
const DATA_PENALTY_AMOUNT = 'data-matchup-penalty-amount';
const DATA_PENALTY_STATUS = 'data-matchup-penalty-status';

function readPath(root, path)
{
    if (!root || !path)
    {
        return root;
    }
    return path.split('.').reduce((node, part) => node?.[part], root);
}

function baseTriangleOf(field, context)
{
    const source = field.defaultFrom;
    if (!source?.file || !context.root)
    {
        return null;
    }
    return readPath(context.root(source.file), source.path);
}

function selectControl({
    options,
    value,
    className,
    label,
    attribute,
    pairKey,
    emptyText,
    onChange,
})
{
    const children = emptyText === null
        ? []
        : [Option('', emptyText)];
    for (const item of options)
    {
        children.push(Option(item, item));
    }
    const control = El(
        'select',
        {
            className,
            attributes: {
                [ARIA_LABEL]: label,
                [attribute]: pairKey,
            },
            on: { [CHANGE_EVENT]: () => onChange(control.value) },
        },
        children,
    );
    control.value = value ?? '';
    return control;
}

function amountControl({
    value,
    className,
    label,
    attribute,
    pairKey,
    onChange,
})
{
    const control = El('input', {
        className,
        attributes: {
            type: NUMBER_TYPE,
            step: STEP_ANY,
            [ARIA_LABEL]: label,
            [attribute]: pairKey,
        },
        on: { [CHANGE_EVENT]: () => onChange(Number(control.value)) },
    });
    control.value = value ?? '';
    return control;
}

function outcomeRow({
    classes,
    text,
    typeOptions,
    statusOptions,
    type,
    amount,
    status,
    pairKey,
    attributes,
    onUpdate,
})
{
    const parts = [
        selectControl({
            options: typeOptions,
            value: type,
            className: classes.select,
            label: text.typeLabel,
            attribute: attributes.type,
            pairKey,
            emptyText: null,
            onChange: (nextType) => onUpdate({
                type: nextType,
                amount,
                status,
            }),
        }),
        amountControl({
            value: amount,
            className: classes.amount,
            label: text.amountLabel,
            attribute: attributes.amount,
            pairKey,
            onChange: (nextAmount) => onUpdate({
                type,
                amount: nextAmount,
                status,
            }),
        }),
    ];
    if (type === TYPE_STACKS)
    {
        parts.push(selectControl({
            options: statusOptions,
            value: status,
            className: classes.select,
            label: text.statusLabel,
            attribute: attributes.status,
            pairKey,
            emptyText: text.emptyChoice,
            onChange: (nextStatus) => onUpdate({
                type,
                amount,
                status: nextStatus,
            }),
        }));
    }
    return El('div', { className: classes.controls }, parts);
}

export class MatchupGridRenderer extends FieldRenderer
{
    constructor(ui, registry)
    {
        super(ui, registry);
        this.expandedLosers = new Set();
    }

    Control(field, value, context)
    {
        const kit = context.kit.matchupGrid;
        const text = kit.text;
        const classes = kit.classes;
        const triangle = value && typeof value === 'object'
            ? value
            : {};
        const base = baseTriangleOf(field, context);
        const stances = GridStances(triangle, base);
        const statusOptions = field.from
            ? context.options(field.from)
            : [];
        const typeOptions = field.bonusTypes || [];
        const table = El('table', { className: classes.table }, [
            this.HeaderRow(stances, classes, text),
            El('tbody', {}, stances.map((row) => this.BodyRow({
                row,
                stances,
                triangle,
                base,
                typeOptions,
                statusOptions,
                classes,
                text,
                context,
            }))),
        ]);
        return El('div', { className: classes.wrap }, [table]);
    }

    HeaderRow(stances, classes, text)
    {
        const cells = [
            El('th', {
                className: classes.corner,
                text: text.corner,
            }),
            ...stances.map((col) => El('th', {
                className: classes.colHead,
                text: col.name,
            })),
        ];
        return El('thead', {}, [El('tr', {}, cells)]);
    }

    BodyRow({
        row,
        stances,
        triangle,
        base,
        typeOptions,
        statusOptions,
        classes,
        text,
        context,
    })
    {
        const cells = [
            El('th', {
                className: classes.rowHead,
                text: row.name,
            }),
            ...stances.map((col) => this.GridCell({
                row,
                col,
                triangle,
                base,
                typeOptions,
                statusOptions,
                classes,
                text,
                context,
            })),
        ];
        return El('tr', {}, cells);
    }

    GridCell({
        row,
        col,
        triangle,
        base,
        typeOptions,
        statusOptions,
        classes,
        text,
        context,
    })
    {
        if (row.id === col.id)
        {
            return El('td', {
                className: classes.diagonal,
                text: text.diagonal,
            });
        }
        const pairKey = MatchupPairKey(row.id, col.id);
        const cell = ReadMatchupCell(triangle, row.id, col.id, base);
        const commit = (patch) =>
        {
            const updated = ApplyMatchupCell(
                triangle,
                row.id,
                col.id,
                {
                    ...cell,
                    ...patch,
                },
                base,
            );
            context.onChange(updated);
            context.refresh();
        };
        const beatsBox = El('input', {
            className: classes.check,
            attributes: {
                type: CHECKBOX_TYPE,
                [ARIA_LABEL]: `${row.name} ${text.beats} ${col.name}`,
                [DATA_BEATS]: pairKey,
            },
            on: { [CHANGE_EVENT]: () => commit({ beats: beatsBox.checked }) },
        });
        beatsBox.checked = Boolean(cell.beats);
        const head = El('label', { className: classes.beatsLabel }, [
            beatsBox,
            El('span', { text: text.beats }),
        ]);
        const children = [head];
        if (cell.beats)
        {
            children.push(
                this.BonusBlock({
                    cell,
                    pairKey,
                    typeOptions,
                    statusOptions,
                    classes,
                    text,
                    commit,
                }),
                this.PenaltyBlock({
                    cell,
                    pairKey,
                    typeOptions,
                    statusOptions,
                    classes,
                    text,
                    commit,
                }),
            );
        }
        return El(
            'td',
            {
                className: cell.beats
                    ? `${classes.cell} ${classes.active}`
                    : classes.cell,
                attributes: { [DATA_PAIR]: pairKey },
            },
            children,
        );
    }

    BonusBlock({
        cell,
        pairKey,
        typeOptions,
        statusOptions,
        classes,
        text,
        commit,
    })
    {
        return outcomeRow({
            classes,
            text,
            typeOptions,
            statusOptions,
            type: cell.bonusType,
            amount: cell.bonusAmount,
            status: cell.bonusStatus,
            pairKey,
            attributes: {
                type: DATA_BONUS_TYPE,
                amount: DATA_BONUS_AMOUNT,
                status: DATA_BONUS_STATUS,
            },
            onUpdate: (next) => commit({
                bonusType: next.type,
                bonusAmount: next.amount,
                bonusStatus: next.status,
            }),
        });
    }

    PenaltyBlock({
        cell,
        pairKey,
        typeOptions,
        statusOptions,
        classes,
        text,
        commit,
    })
    {
        const expanded = cell.hasPenalty || this.expandedLosers.has(pairKey);
        const toggle = Button(
            text.loserToggle,
            classes.loserToggle,
            () =>
            {
                const nextOpen = !expanded;
                if (nextOpen)
                {
                    this.expandedLosers.add(pairKey);
                }
                else
                {
                    this.expandedLosers.delete(pairKey);
                }
                commit({ hasPenalty: nextOpen });
            },
        );
        toggle.setAttribute(DATA_LOSER_TOGGLE, pairKey);
        toggle.setAttribute(ARIA_EXPANDED, String(expanded));
        const parts = [toggle];
        if (expanded)
        {
            parts.push(outcomeRow({
                classes,
                text,
                typeOptions,
                statusOptions,
                type: cell.penaltyType,
                amount: cell.penaltyAmount,
                status: cell.penaltyStatus,
                pairKey,
                attributes: {
                    type: DATA_PENALTY_TYPE,
                    amount: DATA_PENALTY_AMOUNT,
                    status: DATA_PENALTY_STATUS,
                },
                onUpdate: (next) => commit({
                    hasPenalty: true,
                    penaltyType: next.type,
                    penaltyAmount: next.amount,
                    penaltyStatus: next.status,
                }),
            }));
        }
        return El('div', { className: classes.loserBlock }, parts);
    }
}
