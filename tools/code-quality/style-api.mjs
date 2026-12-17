// Checks a file's public surface: JSDoc on its functions and the shape of a module's object.
// Every word and path comes from style-rules.json, so this file holds no literals.
import ts from 'typescript';
import { IsExported, WithoutParentheses } from './style-ast.mjs';

function functionOf(declaration)
{
    if (!declaration.initializer)
    {
        return undefined;
    }
    const expression = WithoutParentheses(declaration.initializer);
    return ts.isFunctionLike(expression)
        ? expression
        : undefined;
}

function declaredFunction(declaration)
{
    return {
        host: declaration,
        target: functionOf(declaration),
        name: declaration.name.text,
    };
}

function documentedFunctions(statement)
{
    if (ts.isFunctionDeclaration(statement) && statement.name && statement.body)
    {
        return [
            {
                host: statement,
                target: statement,
                name: statement.name.text,
            },
        ];
    }
    if (!ts.isVariableStatement(statement))
    {
        return [];
    }
    return statement.declarationList.declarations
        .filter(declaration => ts.isIdentifier(declaration.name) && functionOf(declaration))
        .map(declaredFunction);
}

function lastDocBlock(host)
{
    return ts.getJSDocCommentsAndTags(host)
        .filter(ts.isJSDoc)
        .pop();
}

function hasSummary(docBlock)
{
    const summary = ts.getTextOfJSDocComment(docBlock.comment);
    return Boolean(summary?.trim());
}

function documentsEveryParameter(docBlock, target)
{
    const documentedNames = (docBlock.tags ?? [])
        .filter(ts.isJSDocParameterTag)
        .map(tag => tag.name.getText());
    const parameters = target.parameters;
    const parameterNames = parameters
        .filter(parameter => ts.isIdentifier(parameter.name))
        .map(parameter => parameter.name.text);
    return documentedNames.length >= parameters.length
        && parameterNames.every(name => documentedNames.includes(name));
}

// Nested functions return for themselves, so the walk stops at them.
function returnsValue(node)
{
    if (ts.isReturnStatement(node))
    {
        return Boolean(node.expression);
    }
    if (ts.isFunctionLike(node))
    {
        return false;
    }
    return Boolean(ts.forEachChild(node, returnsValue));
}

function needsReturnsTag(target)
{
    return !ts.isBlock(target.body) || returnsValue(target.body);
}

function docProblem(messages, candidate)
{
    const docBlock = lastDocBlock(candidate.host);
    if (!docBlock)
    {
        return messages.missing;
    }
    if (!hasSummary(docBlock))
    {
        return messages.summary;
    }
    if (!documentsEveryParameter(docBlock, candidate.target))
    {
        return messages.parameters;
    }
    const hasReturnsTag = (docBlock.tags ?? []).some(ts.isJSDocReturnTag);
    return needsReturnsTag(candidate.target) && !hasReturnsTag
        ? messages.returns
        : undefined;
}

function checkJsDoc(
    context,
    node,
    ruleName,
)
{
    const isTopLevel = node.parent && ts.isSourceFile(node.parent);
    const rule = context.rules[ruleName];
    const isExempt = rule.exemptFiles.includes(context.path);
    if (!isTopLevel || isExempt || (!rule.checkHelpers && !IsExported(node)))
    {
        return;
    }
    for (const candidate of documentedFunctions(node))
    {
        const problem = docProblem(rule.messages, candidate);
        if (problem)
        {
            context.reportAt(
                candidate.host,
                ruleName,
                problem + candidate.name,
            );
        }
    }
}

function moduleFolder(rule, path)
{
    const root = rule.roots.find(candidate => path.startsWith(candidate));
    if (!root)
    {
        return undefined;
    }
    const separator = rule.pathSeparator;
    const [folder] = path.slice(root.length).split(separator);
    const entryPaths = rule.entryExtensions
        .map(extension => root + folder + separator + folder + extension);
    return entryPaths.includes(path)
        ? folder
        : undefined;
}

function moduleObjectName(rule, folder)
{
    const wordStart = new RegExp(rule.wordStart.pattern, rule.wordStart.flags);
    const pascalName = folder.replace(wordStart, (match, letter) => letter.toUpperCase());
    return pascalName + rule.exportSuffix;
}

function isExportedConst(statement)
{
    const isConst = Boolean(statement.declarationList.flags & ts.NodeFlags.Const);
    return isConst && IsExported(statement);
}

function exportedObject(source, name)
{
    const declaration = source.statements
        .filter(statement => ts.isVariableStatement(statement) && isExportedConst(statement))
        .flatMap(statement => statement.declarationList.declarations)
        .find(candidate => ts.isIdentifier(candidate.name) && candidate.name.text === name);
    if (!declaration?.initializer)
    {
        return undefined;
    }
    const initializer = WithoutParentheses(declaration.initializer);
    return ts.isObjectLiteralExpression(initializer)
        ? initializer
        : undefined;
}

function checkModuleInterface(
    context,
    node,
    ruleName,
)
{
    const rule = context.rules[ruleName];
    const folder = ts.isSourceFile(node) && moduleFolder(rule, context.path);
    if (!folder)
    {
        return;
    }
    const objectName = moduleObjectName(rule, folder);
    const moduleObject = exportedObject(node, objectName);
    if (!moduleObject)
    {
        context.reportAt(
            node,
            ruleName,
            rule.messages.missing + objectName,
        );
        return;
    }
    const keys = moduleObject.properties.map(property => property.name?.text);
    const missingKeys = rule.requiredKeys.filter(key => !keys.includes(key));
    if (missingKeys.length)
    {
        context.reportAt(
            moduleObject,
            ruleName,
            rule.messages.keys + missingKeys.join(rule.listSeparator),
        );
    }
}

/**
 * The public-surface checks, keyed by their rule name in style-rules.json.
 */
export const API_CHECKS = Object.freeze({
    jsdocOnFunctions: checkJsDoc,
    moduleInterface: checkModuleInterface,
});
