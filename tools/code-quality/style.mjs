// Reports the owner's code-style rules that a formatter cannot apply. Limits come from
// style-rules.json; the caller decides which files are read.
import { readFileSync } from 'node:fs';
import ts from 'typescript';
import { API_CHECKS } from './style-api.mjs';
import { IsExported, WithoutParentheses } from './style-ast.mjs';

const PASCAL_CASE = /^[A-Z][A-Za-z0-9]*$/;
const SINGLE_LETTER_LENGTH = 1;
const NESTING_KINDS = new Set([
    ts.SyntaxKind.IfStatement,
    ts.SyntaxKind.ForStatement,
    ts.SyntaxKind.ForInStatement,
    ts.SyntaxKind.ForOfStatement,
    ts.SyntaxKind.WhileStatement,
    ts.SyntaxKind.DoStatement,
    ts.SyntaxKind.SwitchStatement,
    ts.SyntaxKind.TryStatement,
]);
const NAMED_DECLARATION_KINDS = new Set([
    ts.SyntaxKind.VariableDeclaration,
    ts.SyntaxKind.Parameter,
    ts.SyntaxKind.BindingElement,
    ts.SyntaxKind.FunctionDeclaration,
    ts.SyntaxKind.FunctionExpression,
    ts.SyntaxKind.ClassDeclaration,
]);
const NESTED_OBJECT_PARENT_KINDS = new Set([
    ts.SyntaxKind.PropertyAssignment,
    ts.SyntaxKind.ArrayLiteralExpression,
]);
const SCRIPT_KINDS = {
    '.ts': ts.ScriptKind.TS,
    '.mts': ts.ScriptKind.TS,
};

export const STYLE_RULES = JSON.parse(
    readFileSync(new URL('style-rules.json', import.meta.url), 'utf8'),
);

function scriptKind(path)
{
    const extension = path.slice(path.lastIndexOf('.'));
    return SCRIPT_KINDS[extension] ?? ts.ScriptKind.JS;
}

function lineOf(context, position)
{
    return context.source.getLineAndCharacterOfPosition(position).line + 1;
}

function startLine(context, node)
{
    return lineOf(context, node.getStart(context.source));
}

function columnOf(context, node)
{
    const position = node.getStart(context.source);
    return context.source.getLineAndCharacterOfPosition(position).character;
}

function endLine(context, node)
{
    return lineOf(context, node.getEnd());
}

function report(
    context,
    line,
    ruleName,
    message,
)
{
    context.problems.push({ line, text: `${context.path}:${line}: ${ruleName}: ${message}` });
}

function addBreakBefore(context, position)
{
    context.breaks.add(position);
}

function outerParent(node)
{
    let parent = node.parent;
    while (parent && ts.isParenthesizedExpression(parent))
    {
        parent = parent.parent;
    }
    return parent;
}

function checkLineLength(context, text)
{
    const limit = context.rules.lineLength.max;
    const lines = text.split('\n');
    lines.forEach((lineText, index) =>
    {
        const length = lineText.replace(/\r$/, '').length;
        if (length > limit)
        {
            report(
                context,
                index + 1,
                'lineLength',
                `line is ${length} characters, max ${limit}`,
            );
        }
    });
}

function checkFunctionLength(context, node)
{
    if (!ts.isFunctionLike(node) || !node.body)
    {
        return;
    }
    const limit = context.rules.functionLength.max;
    const firstLine = startLine(context, node);
    const lineCount = endLine(context, node) - firstLine + 1;
    if (lineCount > limit)
    {
        report(
            context,
            firstLine,
            'functionLength',
            `function spans ${lineCount} lines, max ${limit}`,
        );
    }
}

function isElseIf(node)
{
    const parent = node.parent;
    return ts.isIfStatement(node) && ts.isIfStatement(parent) && parent.elseStatement === node;
}

function nextDepth(
    context,
    node,
    depth,
)
{
    if (ts.isFunctionLike(node))
    {
        return 0;
    }
    if (!NESTING_KINDS.has(node.kind) || isElseIf(node))
    {
        return depth;
    }
    const deeper = depth + 1;
    const limit = context.rules.nestingDepth.max;
    if (context.rules.nestingDepth.enabled && deeper === limit + 1)
    {
        const message = `blocks nest ${deeper} deep, max ${limit}; use a guard clause or helper`;
        report(
            context,
            startLine(context, node),
            'nestingDepth',
            message,
        );
    }
    return deeper;
}

function checkSplitTernary(context, node)
{
    const questionLine = lineOf(context, node.questionToken.getStart(context.source));
    const colonLine = lineOf(context, node.colonToken.getStart(context.source));
    const conditionEnd = endLine(context, node.condition);
    const whenTrueEnd = endLine(context, node.whenTrue);
    if (questionLine > conditionEnd && colonLine > whenTrueEnd)
    {
        return;
    }
    addBreakBefore(context, node.questionToken.getStart(context.source));
    addBreakBefore(context, node.colonToken.getStart(context.source));
    report(
        context,
        questionLine,
        'splitTernary',
        'put the ? part and the : part on their own lines',
    );
}

function checkNestedTernary(context, node)
{
    const parent = outerParent(node);
    if (!parent || !ts.isConditionalExpression(parent))
    {
        return;
    }
    const inCondition = WithoutParentheses(parent.condition) === node;
    const onOneLine = startLine(context, node) === endLine(context, node);
    const indented =
        columnOf(context, node.questionToken) > columnOf(context, parent.questionToken);
    if (inCondition || onOneLine || !indented)
    {
        const message = 'nest a ternary on its own lines, one level deeper, never in the condition';
        report(
            context,
            startLine(context, node),
            'nestedTernary',
            message,
        );
    }
}

function checkTernary(context, node)
{
    if (!ts.isConditionalExpression(node))
    {
        return;
    }
    if (context.rules.splitTernary.enabled)
    {
        checkSplitTernary(context, node);
    }
    if (context.rules.nestedTernary.enabled)
    {
        checkNestedTernary(context, node);
    }
}

function checkSingleLetterName(context, node)
{
    if (!NAMED_DECLARATION_KINDS.has(node.kind) || !node.name || !ts.isIdentifier(node.name))
    {
        return;
    }
    const name = node.name.text;
    const allowed = context.rules.singleLetterName.allowed;
    if (name.length === SINGLE_LETTER_LENGTH && !allowed.includes(name))
    {
        report(
            context,
            startLine(context, node.name),
            'singleLetterName',
            `rename '${name}'`,
        );
    }
}

function exportedCallableNames(node)
{
    if (!IsExported(node))
    {
        return [];
    }
    if ((ts.isFunctionDeclaration(node) || ts.isClassDeclaration(node)) && node.name)
    {
        return [node.name];
    }
    if (!ts.isVariableStatement(node))
    {
        return [];
    }
    return node.declarationList.declarations
        .filter(declaration => ts.isIdentifier(declaration.name) && declaration.initializer)
        .filter(declaration => ts.isFunctionLike(WithoutParentheses(declaration.initializer)))
        .map(declaration => declaration.name);
}

function checkExportCase(context, node)
{
    for (const nameNode of exportedCallableNames(node))
    {
        const name = nameNode.text;
        if (!PASCAL_CASE.test(name) && !context.exemptExports.has(name))
        {
            const line = startLine(context, nameNode);
            report(
                context,
                line,
                'exportCase',
                `exported '${name}' must be PascalCase`,
            );
        }
    }
}

function listItems(node)
{
    if (ts.isArrayLiteralExpression(node) || ts.isArrayBindingPattern(node))
    {
        // A hole in a sparse array has no text of its own to move.
        return node.elements.filter(element => !ts.isOmittedExpression(element));
    }
    if (ts.isObjectLiteralExpression(node))
    {
        return node.properties;
    }
    if (ts.isObjectBindingPattern(node))
    {
        return node.elements;
    }
    if (ts.isCallExpression(node) || ts.isNewExpression(node))
    {
        return node.arguments ?? [];
    }
    return ts.isFunctionLike(node)
        ? node.parameters
        : [];
}

function checkVerticalList(context, node)
{
    const items = listItems(node);
    const limit = context.rules.verticalList.maxInline;
    if (items.length <= limit)
    {
        return;
    }
    const sharedItems = items.filter((item, index) =>
        index > 0 && startLine(context, item) === endLine(context, items[index - 1])
    );
    if (sharedItems.length)
    {
        addBreakBefore(context, items[0].getStart(context.source));
        sharedItems.forEach(item => addBreakBefore(context, item.getStart(context.source)));
        const message = `${items.length} items: put each on its own line (max ${limit} inline)`;
        report(
            context,
            startLine(context, items[0]),
            'verticalList',
            message,
        );
    }
}

function checkNestedObject(context, node)
{
    if (!ts.isObjectLiteralExpression(node) || !node.properties.length)
    {
        return;
    }
    const parent = outerParent(node);
    const isNested = parent && NESTED_OBJECT_PARENT_KINDS.has(parent.kind);
    if (isNested && startLine(context, node) === endLine(context, node))
    {
        addBreakBefore(context, node.properties[0].getStart(context.source));
        report(
            context,
            startLine(context, node),
            'nestedObject',
            'spread the nested object over lines',
        );
    }
}

const NODE_CHECKS = [
    ['functionLength', checkFunctionLength],
    ['nestedTernary', checkTernary],
    ['splitTernary', checkTernary],
    ['singleLetterName', checkSingleLetterName],
    ['exportCase', checkExportCase],
    ['verticalList', checkVerticalList],
    ['nestedObject', checkNestedObject],
    ...Object.entries(API_CHECKS),
];

// Maps each enabled check to the first rule name it serves, so a shared check runs once.
function enabledChecks(rules)
{
    const checks = new Map();
    for (const [ruleName, check] of NODE_CHECKS)
    {
        if (rules[ruleName].enabled && !checks.has(check))
        {
            checks.set(check, ruleName);
        }
    }
    return checks;
}

function visit(
    context,
    node,
    depth,
)
{
    for (const [check, ruleName] of context.checks)
    {
        check(
            context,
            node,
            ruleName,
        );
    }
    const childDepth = nextDepth(
        context,
        node,
        depth,
    );
    ts.forEachChild(node, child =>
        visit(
            context,
            child,
            childDepth,
        ));
}

function reportAt(
    context,
    node,
    ruleName,
    message,
)
{
    report(
        context,
        startLine(context, node),
        ruleName,
        message,
    );
}

function createContext(
    path,
    rules,
    source,
    exemptExports,
)
{
    const context = {
        path,
        rules,
        source,
        problems: [],
        checks: enabledChecks(rules),
        exemptExports: new Set(exemptExports),
        breaks: new Set(),
    };
    context.reportAt = reportAt.bind(undefined, context);
    return context;
}

function auditSource(
    path,
    text,
    rules,
    exemptExports,
)
{
    const source = ts.createSourceFile(
        path,
        text,
        ts.ScriptTarget.Latest,
        true,
        scriptKind(path),
    );
    const context = createContext(
        path,
        rules,
        source,
        exemptExports,
    );
    if (rules.lineLength.enabled)
    {
        checkLineLength(context, text);
    }
    visit(
        context,
        source,
        0,
    );
    return context;
}

/**
 * Lists the style problems in one source file.
 * @param {string} path The file's repo-relative path.
 * @param {string} text The file's source text.
 * @param {object} rules The rule limits, style-rules.json by default.
 * @param {string[]} exemptExports Export names exempt from the export case rule.
 * @returns {string[]} One line per problem, sorted by line.
 */
export function AuditStyle(
    path,
    text,
    rules = STYLE_RULES,
    exemptExports = [],
)
{
    const context = auditSource(
        path,
        text,
        rules,
        exemptExports,
    );
    return context.problems
        .sort((first, second) => first.line - second.line)
        .map(problem => problem.text);
}

/**
 * Lists where one inserted line break lets the formatter finish a vertical split.
 * @param {string} path The file's repo-relative path.
 * @param {string} text The file's source text.
 * @param {object} rules The rule limits, style-rules.json by default.
 * @returns {number[]} Break positions, last first.
 */
export function StyleBreakPositions(
    path,
    text,
    rules = STYLE_RULES,
)
{
    const context = auditSource(
        path,
        text,
        rules,
        [],
    );
    return [...context.breaks].sort((first, second) => second - first);
}
