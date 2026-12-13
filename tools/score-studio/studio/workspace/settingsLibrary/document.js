// Field edits replace just the selected JSON token. No reformatting, path splitting or
// expansion of templates. CSV uses the same comment-aware codec as the content editor.
import { CsvShapeProblems, FormatCsvLike, ParseCsvTable } from '../../../contentEditor/csvText.js';
import { WorldPresetProblems } from '../../../engineAdapter.js';
import profiles from '../documents/profiles.json' with { type: 'json' };
import { AudioProblems } from './audioValidation.js';
import { BattleProblems } from './battleValidation.js';
import { MenuProblems } from './menuValidation.js';
import { PaletteProblems } from './paletteValidation.js';
import phrases from '../../../../../docs/score-studio/settings-sources/phrases.json'
    with { type: 'json' };
import config from './library.json' with { type: 'json' };

const encode = JSON.stringify;
const kind = value => value === null ? null : Array.isArray(value) ? Array : typeof value;
const isGroup = value => value !== null && typeof value === typeof {};
const pathsEqual = (a, b) => encode(a) === encode(b);

export function Caption(key)
{
    return String(key).replace(/([a-z\d])([A-Z])/g, config.pair)
        .replace(/[_-]+/g, config.space).replace(/^./, first => first.toUpperCase());
}

function rowName(value, index)
{
    const name = config.idKeys.map(key => value?.[key])
        .find(item => item && !isGroup(item));
    const id = value?.id ?? value?.key;
    const stable = id && !isGroup(id) && String(id).toLowerCase() !== String(name).toLowerCase()
        ? id : null;
    return [config.item, index + 1, name, stable].filter(Boolean).join(config.space);
}

function checkedJson(text)
{
    const data = JSON.parse(text, (key, value) =>
    {
        if (typeof value === typeof 0 && !Number.isFinite(value))
        {
            throw new Error(config.number);
        }
        return value;
    });
    const keys = [];
    // Detect ambiguous keys, including equivalent escapes, before offering any edit.
    for (const token of text.matchAll(/"(?:[^"\\]|\\.)*"\s*:?|[{}]/g))
    {
        if (token[0] === config.brace)
        {
            keys.push(new Set());
        }
        else if (token[0].endsWith(config.colon))
        {
            const key = JSON.parse(token[0].slice(0, -1));
            if (keys.at(-1).has(key))
            {
                throw new Error([config.duplicate, key].join(config.dot));
            }
            keys.at(-1).add(key);
        }
        else if (!token[0].startsWith(config.quote))
        {
            keys.pop();
        }
    }
    return data;
}

function jsonSpan(text, target)
{
    const tokens = text.matchAll(/"(?:[^"\\]|\\.)*"|[{}\[\],:]|[^\s{}\[\],:"]+/g);
    const take = () => tokens.next().value;
    let span;
    function scan(path)
    {
        const first = take();
        const array = first[0] === config.left;
        let end = first.index + first[0].length;
        if (array || first[0] === config.brace)
        {
            let index = 0;
            const closed = () => /^\s*[\]}]/.test(text.slice(end));
            if (!closed())
            {
                do
                {
                    const key = array ? index++ : JSON.parse(take()[0]);
                    if (!array)
                    {
                        take();
                    }
                    end = scan([...path, key]);
                }
                while (take()[0] === config.comma);
            }
            else
            {
                take();
            }
            end += text.slice(end).match(/^\s*[\]}]/)[0].length;
        }
        if (path.length === target.length && pathsEqual(path, target))
        {
            span = [first.index, end];
        }
        return end;
    }
    scan([]);
    if (!span)
    {
        throw new Error(config.words.missing);
    }
    return span;
}

function table(text, columns)
{
    const data = ParseCsvTable(text);
    if (CsvShapeProblems(text).length || !data.columns.length
        || (columns && !pathsEqual(columns, data.columns)))
    {
        throw new Error(config.csvError);
    }
    return data;
}

function describe(parent, key, columns, path)
{
    if (columns && path.length === 1)
    {
        return Caption(columns[key]);
    }
    if (!Array.isArray(parent))
    {
        return Caption(key);
    }
    return columns ? [key + 1, parent[key][0]].join(config.dot) : rowName(parent[key], key);
}

export function At(root, path)
{
    return path.reduce((node, key) => Object.hasOwn(node ?? {}, key) ? node[key] : undefined, root);
}

export function Fields(root, columns)
{
    const result = [];
    function walk(value, path, labels)
    {
        const group = isGroup(value);
        const keys = group ? Object.keys(value) : [];
        if (path.length || !group)
        {
            const title = labels.join(config.sep) || config.value;
            result.push({ path, labels, title, value, group, length: keys.length });
        }
        for (const key of keys)
        {
            const part = Array.isArray(value) ? Number(key) : key;
            const label = describe(value, part, columns, path);
            walk(value[key], [...path, part], [...labels, label]);
        }
    }
    walk(root, [], []);
    return result;
}

export function FilterFields(rows, path, query)
{
    const terms = query.trim().toLowerCase().split(/\s+/);
    const matches = rows.filter(row =>
    {
        if (!path.every((key, index) => key === row.path[index]))
        {
            return false;
        }
        if (!query.trim())
        {
            return row.path.length === path.length + 1 || !row.path.length;
        }
        const text = [row.title, ...row.path, row.group ? '' : row.value]
            .join(config.space).toLowerCase();
        return !row.group && terms.every(term => text.includes(term));
    });
    if (!query.trim())
    {
        return matches;
    }
    const exact = query.trim().toLowerCase();
    const rank = row => [row.labels.at(-1), row.title, row.value]
        .some(value => String(value).toLowerCase() === exact);
    return matches.sort((a, b) => Number(rank(b)) - Number(rank(a)));
}

export function Differences(before, after)
{
    const changes = [];
    function compare(old, next, path)
    {
        if (old === next)
        {
            return;
        }
        if (isGroup(old) && isGroup(next) && Array.isArray(old) === Array.isArray(next))
        {
            const keys = new Set([...Object.keys(old), ...Object.keys(next)]);
            for (const key of keys)
            {
                compare(At(old, [key]), At(next, [key]), [...path, key]);
            }
            return;
        }
        changes.push({ title: path.join(config.sep) || config.value, old, next });
    }
    compare(before, after, []);
    return changes;
}

const defaults = Object.fromEntries(phrases.map(text => [text, text]));

function wordingIssues(data)
{
    const tokens = text => (text.match(/\{\d+\}/g) ?? []).sort();
    const valid = isGroup(data?.overrides) && !Array.isArray(data.overrides)
        && Object.entries(data.overrides).every(([key, text]) => key.trim()
            && typeof text === typeof '' && pathsEqual(tokens(key), tokens(text)));
    return valid ? [] : [config.badWording];
}

export function SettingsProblems(file, data)
{
    if (file.endsWith(config.wording))
    {
        return wordingIssues(data);
    }
    if (file.endsWith(profiles.path))
    {
        return WorldPresetProblems(data);
    }
    return [AudioProblems, BattleProblems, MenuProblems, PaletteProblems]
        .flatMap(check => check(file, data));
}

export class SettingsDocument
{
    undo = [];
    redo = [];

    constructor(file, text)
    {
        this.file = file;
        this.csv = file.endsWith(config.csv);
        this.wording = file.endsWith(config.wording);
        this.Load(text);
        this.base = text;
        this.original = this.data;
    }

    get dirty()
    {
        return this.base !== this.text;
    }

    Load(text)
    {
        const parsed = this.csv ? table(text, this.columns) : null;
        const data = parsed ? parsed.rows : checkedJson(text);
        if (this.original !== undefined && kind(data) !== kind(this.original))
        {
            throw new Error(config.wrongRoot);
        }
        if (this.wording && wordingIssues(data).length)
        {
            throw new Error(config.badWording);
        }
        const rows = this.wording
            ? Fields({ ...defaults, ...data.overrides }).map(row =>
                ({ ...row, title: row.path[0], labels: row.path }))
            : Fields(data, parsed?.columns);
        this.data = data;
        this.columns = parsed?.columns;
        this.rows = rows;
        this.text = text;
    }

    Replace(text)
    {
        if (text !== this.text)
        {
            const previous = this.text;
            this.Load(text);
            this.undo = [...this.undo, previous].slice(-config.maxUndo);
            this.redo = [];
        }
    }

    Set(path, value)
    {
        if (this.wording)
        {
            const [key] = path;
            const overrides = { ...this.data.overrides, [key]: value };
            if (key === value)
            {
                delete overrides[key];
            }
            const next = { ...this.data, overrides };
            if (wordingIssues(next).length)
            {
                throw new Error(config.badWording);
            }
            this.Replace(encode(next, null, config.indent) + config.line);
            return;
        }
        const current = At(this.data, path);
        if (current === undefined || value === undefined
            || (typeof value === typeof 0 && !Number.isFinite(value)))
        {
            throw new Error(config.invalid);
        }
        if (encode(current) === encode(value))
        {
            return;
        }
        if (this.csv)
        {
            const rows = structuredClone(this.data);
            At(rows, path.slice(0, -1))[path.at(-1)] = value;
            const text = FormatCsvLike(this.text, { rows, columns: this.columns });
            if (!pathsEqual(table(text, this.columns).rows, rows))
            {
                throw new Error(config.csvError);
            }
            this.Replace(text);
            return;
        }
        const [start, end] = jsonSpan(this.text, path);
        this.Replace(this.text.slice(0, start) + encode(value) + this.text.slice(end));
    }

    Append(path, key, value)
    {
        const current = At(this.data, path);
        if (this.csv)
        {
            const rows = [...this.data, value];
            const text = FormatCsvLike(this.text, { rows, columns: this.columns });
            if (!pathsEqual(table(text, this.columns).rows, rows))
            {
                throw new Error(config.csvError);
            }
            this.Replace(text);
            return;
        }
        if (!isGroup(current))
        {
            throw new Error(config.invalidGroup);
        }
        const array = Array.isArray(current);
        if (!array && (!key?.trim() || Object.hasOwn(current, key)))
        {
            throw new Error(config.duplicateKey);
        }
        const [, end] = jsonSpan(this.text, path);
        const separator = Object.keys(current).length ? config.comma + config.space : '';
        const label = array ? '' : encode(key) + config.colon + config.space;
        const point = end - 1;
        const added = separator + label + encode(value);
        this.Replace(this.text.slice(0, point) + added + this.text.slice(point));
    }

    Step(stack, other)
    {
        if (stack.length)
        {
            other.push(this.text);
            this.Load(stack.pop());
        }
    }

    async Save(api)
    {
        const { text, file, base } = this;
        const problems = [
            ...SettingsProblems(file, this.data),
            ...await api.ValidateFile(file, text),
        ];
        if (problems.length)
        {
            throw new Error(problems.join(config.line));
        }
        const result = await api.SaveFile(file, text, base);
        const saved = await api.ReadFile(file);
        const actual = new SettingsDocument(file, saved);
        if (!pathsEqual(actual.data, this.data))
        {
            throw new Error(config.mismatch);
        }
        this.Load(saved);
        this.base = saved;
        this.original = this.data;
        return result;
    }
}
