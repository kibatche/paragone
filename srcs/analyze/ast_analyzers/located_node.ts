import type * as t from "@babel/types";

/** Nœud Babel dont la position source est connue. */
export type LocatedNode = t.Node & {
  loc: t.SourceLocation;
  start: number;
  end: number;
};

export function isLocated(node: t.Node): node is LocatedNode {
  return node.loc != null && node.start != null && node.end != null;
}
