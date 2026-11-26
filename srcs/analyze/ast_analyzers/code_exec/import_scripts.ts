/**
 * @author [A likely boring stuff made by] Shevek
 * @desc import_scripts.ts : `importScripts(url, …)` : chaque URL est chargée, puis son script s'exécute dans
 *       la portée du worker. Toutes les origines sont admises, contrairement à `new Worker(url)`.
 */
import { type AnalyzerMatch, type AnalyzerParams } from "../../constants/types";
import { NodePath, type Visitor } from "@babel/traverse";
import * as t from "@babel/types";
import { isLocated } from "../located_node";
import { buildCallSinkMatch } from "./call_sink";

export const IMPORT_SCRIPTS_ANALYZER_NAME = "import-scripts";

const IMPORT_SCRIPTS = "importScripts";
const WORKER_GLOBALS = ["self", "window", "globalThis"];

//importScripts(x) | self.importScripts(x) | this.importScripts(x)
export function isImportScriptsCall(
  node: t.CallExpression | t.OptionalCallExpression,
): boolean {
  const callee = node.callee;
  if (t.isIdentifier(callee)) return callee.name === IMPORT_SCRIPTS;
  if (!t.isMemberExpression(callee) && !t.isOptionalMemberExpression(callee))
    return false;
  const named =
    (t.isIdentifier(callee.property) &&
      !callee.computed &&
      callee.property.name === IMPORT_SCRIPTS) ||
    (t.isStringLiteral(callee.property) &&
      callee.property.value === IMPORT_SCRIPTS);
  return (
    named &&
    (t.isThisExpression(callee.object) ||
      (t.isIdentifier(callee.object) &&
        WORKER_GLOBALS.includes(callee.object.name)))
  );
}

const importScriptsAnalyzerBuilder = (
  args: AnalyzerParams,
  matchesReturn: AnalyzerMatch[],
): Visitor => {
  const handle = (
    path: NodePath<t.CallExpression | t.OptionalCallExpression>,
  ) => {
    const node = path.node;
    if (!isLocated(node) || !isImportScriptsCall(node)) return;

    const match = buildCallSinkMatch(
      args,
      node,
      path,
      IMPORT_SCRIPTS_ANALYZER_NAME,
      path.get("arguments").map((argument, index) => ({
        path: argument,
        index,
      })),
    );
    if (match) matchesReturn.push(match);
  };
  return { CallExpression: handle, OptionalCallExpression: handle };
};

export { importScriptsAnalyzerBuilder };
