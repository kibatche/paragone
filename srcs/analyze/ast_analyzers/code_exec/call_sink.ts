import { type AnalyzerMatch, type AnalyzerParams } from "../../constants/types";
import { type NodePath } from "@babel/traverse";
import { processStringConcatenation } from "../cspt/cspt_utils";
import { type LocatedNode } from "../located_node";
import {
  getTaintTable,
  taintIdentifier,
} from "../../taint/set_identifier_value";
import {
  buildSinkContext,
  taintReport,
  normalizeNode,
} from "../../taint/taint_report";
import { LEAD_SCHEMA_VERSION, type Lead } from "../../constants/lead";
import { SHA256 } from "bun";
import { randomBytes } from "crypto";

/** Argument d'appel que le sink évalue, avec son rang dans la liste d'arguments. */
export interface SinkArgument {
  path: NodePath;
  index: number;
}

/**
 * @brief Match CODE_EXEC d'un appel dont certains arguments sont évalués.
 * @return `null` quand aucun argument n'a de rapport de teinte.
 */
export function buildCallSinkMatch(
  args: AnalyzerParams,
  node: LocatedNode,
  owner: NodePath,
  analyzerName: string,
  sinkArguments: SinkArgument[],
): AnalyzerMatch | null {
  const leads: Lead[] = [];
  for (const { path: argument, index } of sinkArguments) {
    const rootId = taintIdentifier(argument);
    const context = buildSinkContext(argument, owner);
    const taint = taintReport(rootId, getTaintTable(), args.source, context);
    if (!taint) continue;
    const normalizedNode = normalizeNode(rootId, getTaintTable(), context);
    const hash = SHA256.hash(
      normalizedNode ?? randomBytes(256).toString(),
      "hex",
    ).toString();
    leads.push({
      schemaVersion: LEAD_SCHEMA_VERSION,
      class: ["CODE_EXEC"],
      hash: hash,
      analyzerName: analyzerName,
      slot: { kind: "call-argument", index: index },
      reconstructed: processStringConcatenation(argument.node),
      taint: taint,
    });
  }
  if (leads.length === 0) return null;
  return {
    filePath: args.filePath,
    analyzerName: analyzerName,
    value: args.source.slice(node.start, node.end),
    start: node.loc.start,
    end: node.loc.end,
    leads: leads,
  };
}
