// Syntax-tree helpers shared by the style checks.
import ts from 'typescript';

/**
 * Tells whether a declaration carries the export keyword.
 * @param {ts.Node} node The declaration to test.
 * @returns {boolean} True when the declaration is exported.
 */
export function IsExported(node)
{
    const modifiers = ts.canHaveModifiers(node)
        ? ts.getModifiers(node)
        : undefined;
    return (modifiers ?? []).some(modifier => modifier.kind === ts.SyntaxKind.ExportKeyword);
}

/**
 * Strips any parentheses wrapped around an expression.
 * @param {ts.Node} node The expression, maybe parenthesized.
 * @returns {ts.Node} The innermost expression.
 */
export function WithoutParentheses(node)
{
    let current = node;
    while (ts.isParenthesizedExpression(current))
    {
        current = current.expression;
    }
    return current;
}
