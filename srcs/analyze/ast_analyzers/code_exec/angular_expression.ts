/**
 * @author [A likely boring stuff made by] Shevek
 * @desc angular_expression.ts : expressions AngularJS évaluées sur une chaîne : `$scope.$eval|$evalAsync|$apply|
 *       $applyAsync|$watch|$watchCollection|$watchGroup(x)`, `$compile(x)`, `$parse(x)`, `$interpolate(x)` et
 *       `$filter("orderBy")(liste, x)`. Une fonction passée à ces points d'entrée n'est pas évaluée.
 */
import { type AnalyzerMatch, type AnalyzerParams } from "../../constants/types";
import { NodePath, type Visitor } from "@babel/traverse";
import * as t from "@babel/types";
import { isLocated } from "../located_node";
import { buildCallSinkMatch } from "./call_sink";

export const ANGULAR_EXPRESSION_ANALYZER_NAME = "angular-expression";

const SCOPE_METHODS = [
  "$eval",
  "$evalAsync",
  "$apply",
  "$applyAsync",
  "$watch",
  "$watchCollection",
  "$watchGroup",
];
const EXPRESSION_SERVICES = ["$compile", "$parse", "$interpolate"];
const FILTER_SERVICE = "$filter";
const ORDER_BY = "orderBy";
// `$filter("orderBy")(liste, expression)` : l'expression est le second argument.
const ORDER_BY_EXPRESSION_INDEX = 1;

function propertyName(
  node: t.MemberExpression | t.OptionalMemberExpression,
): string | null {
  if (t.isIdentifier(node.property) && !node.computed)
    return node.property.name;
  if (t.isStringLiteral(node.property)) return node.property.value;
  return null;
}

/** @return Le rang de l'argument évalué comme expression, ou `undefined` si l'appel n'en évalue pas. */
export function angularExpressionIndex(
  node: t.CallExpression | t.OptionalCallExpression,
): number | undefined {
  const callee = node.callee;
  if (t.isIdentifier(callee))
    return EXPRESSION_SERVICES.includes(callee.name) &&
      node.arguments.length >= 1
      ? 0
      : undefined;
  if (t.isMemberExpression(callee) || t.isOptionalMemberExpression(callee)) {
    const method = propertyName(callee);
    return method !== null &&
      SCOPE_METHODS.includes(method) &&
      node.arguments.length >= 1
      ? 0
      : undefined;
  }
  if (
    t.isCallExpression(callee) &&
    t.isIdentifier(callee.callee, { name: FILTER_SERVICE }) &&
    t.isStringLiteral(callee.arguments[0], { value: ORDER_BY })
  )
    return node.arguments.length > ORDER_BY_EXPRESSION_INDEX
      ? ORDER_BY_EXPRESSION_INDEX
      : undefined;
  return undefined;
}

const angularExpressionAnalyzerBuilder = (
  args: AnalyzerParams,
  matchesReturn: AnalyzerMatch[],
): Visitor => {
  const handle = (
    path: NodePath<t.CallExpression | t.OptionalCallExpression>,
  ) => {
    const node = path.node;
    if (!isLocated(node)) return;
    const index = angularExpressionIndex(node);
    const argument =
      index === undefined ? undefined : path.get("arguments")[index];
    // Une fonction littérale n'est jamais évaluée comme expression.
    if (index === undefined || !argument || argument.isFunction()) return;

    const match = buildCallSinkMatch(
      args,
      node,
      path,
      ANGULAR_EXPRESSION_ANALYZER_NAME,
      [{ path: argument, index }],
    );
    if (match) matchesReturn.push(match);
  };
  return { CallExpression: handle, OptionalCallExpression: handle };
};

export { angularExpressionAnalyzerBuilder };
