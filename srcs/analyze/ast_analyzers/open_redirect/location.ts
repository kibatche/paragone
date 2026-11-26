import { type AnalyzerMatch, type AnalyzerParams } from "../../constants/types";
import { NodePath, type Visitor } from "@babel/traverse";
import * as t from "@babel/types";
import { type Lead, LEAD_SCHEMA_VERSION } from "../../constants/lead";
import {
  taintIdentifier,
  getTaintTable,
} from "../../taint/set_identifier_value";
import {
  taintReport,
  buildSinkContext,
  normalizeNode,
} from "../../taint/taint_report";
import { processStringConcatenation } from "../cspt/cspt_utils";
import { navigationImpactClasses } from "./navigation_sink";
import { isLocated, type LocatedNode } from "../located_node";
import { SHA256 } from "bun";
import { randomBytes } from "crypto";

export const LOCATION_ANALYZER_NAME = "location";

// Common location properties and methods
const LOCATION_PROPERTIES = [
  "href",
  "protocol",
  "host",
  "hostname",
  "port",
  "pathname",
  "search",
  "hash",
  "origin",
];

/**
 * Propriétés dont l'assignation remplace l'URL ENTIÈRE, donc exécute le schéma qu'elle porte.
 *
 * `href` est la seule de `LOCATION_PROPERTIES` dans ce cas. Les autres ne réécrivent qu'un
 * composant de l'URL courante — `hash`, `search`, `pathname`, `host`, `hostname`, `port` et
 * `protocol` ne peuvent pas porter de schéma exécutable, et `origin` est en lecture seule. Les y
 * inclure ferait de chaque redirection ouverte une fausse XSS.
 */
const WHOLE_URL_PROPERTIES = ["href"];

/**
 * @brief Nom de la propriété assignée, qu'elle soit écrite en identifiant ou en littéral.
 * @return Le nom, ou `null` si la propriété est calculée dynamiquement (donc indécidable ici).
 */
function assignedPropertyName(
  node: t.MemberExpression | t.OptionalMemberExpression,
): string | null {
  if (t.isIdentifier(node.property) && !node.computed)
    return node.property.name;
  if (t.isStringLiteral(node.property)) return node.property.value;
  return null;
}

type MemberLike = t.MemberExpression | t.OptionalMemberExpression;

function isMemberLike(node: t.Node): node is MemberLike {
  return t.isMemberExpression(node) || t.isOptionalMemberExpression(node);
}

/** `location` ou `<quoi que ce soit>.location` : un objet Location. */
function isLocationObject(obj: t.Node): boolean {
  return (
    t.isIdentifier(obj, { name: "location" }) ||
    (isMemberLike(obj) && assignedPropertyName(obj) === "location")
  );
}

export function isLocationAssignment(node: MemberLike): boolean {
  const okProp =
    (t.isIdentifier(node.property) &&
      !node.computed &&
      LOCATION_PROPERTIES.includes(node.property.name)) ||
    (t.isStringLiteral(node.property) &&
      LOCATION_PROPERTIES.includes(node.property.value));

  return isLocationObject(node.object) && okProp;
}

/**
 * Racines dont la propriété `location` est celle de la page. Une racine arbitraire n'en est pas
 * une : `config.location = v` écrit dans un objet applicatif, pas dans la navigation.
 */
const GLOBAL_ROOTS = [
  "window",
  "self",
  "top",
  "parent",
  "globalThis",
  "document",
];

/** `location` ou `<racine globale>.location` : la Location de la page elle-même. */
function isPageLocation(node: t.Node): boolean {
  if (t.isIdentifier(node, { name: "location" })) return true;
  return (
    isMemberLike(node) &&
    assignedPropertyName(node) === "location" &&
    t.isIdentifier(node.object) &&
    GLOBAL_ROOTS.includes(node.object.name)
  );
}

/** Méthodes de `Location` qui naviguent vers l'URL passée en unique argument. */
const NAVIGATION_METHODS = ["assign", "replace"];

/**
 * `location.assign(x)` et `location.replace(x)`, avec un seul argument : `String.replace` en
 * prend deux, ce qui écarte une chaîne nommée `location`.
 */
export function isLocationNavigationCall(
  node: t.CallExpression | t.OptionalCallExpression,
): boolean {
  const callee = node.callee;
  if (!isMemberLike(callee) || node.arguments.length !== 1) return false;
  const method = assignedPropertyName(callee);
  return (
    method !== null &&
    NAVIGATION_METHODS.includes(method) &&
    isLocationObject(callee.object)
  );
}

/**
 * @brief Match d'un sink de navigation sur `location` : la valeur teintée y est `argument`.
 * @param replacesWholeUrl Le sink remplace l'URL entière, donc exécute le schéma qu'elle porte.
 * @return `null` quand le rapport de teinte est vide.
 */
function buildLocationMatch(
  args: AnalyzerParams,
  node: LocatedNode,
  argument: NodePath,
  owner: NodePath,
  slot: Lead["slot"],
  replacesWholeUrl: boolean,
): AnalyzerMatch | null {
  const rootId = taintIdentifier(argument);
  const context = buildSinkContext(argument, owner);
  const taint = taintReport(rootId, getTaintTable(), args.source, context);
  if (!taint) return null;
  const normalizedNode = normalizeNode(rootId, getTaintTable(), context);
  const hash = SHA256.hash(
    normalizedNode ?? randomBytes(256).toString(),
    "hex",
  ).toString();
  const lead: Lead = {
    schemaVersion: LEAD_SCHEMA_VERSION,
    class: navigationImpactClasses(taint, replacesWholeUrl),
    hash: hash,
    analyzerName: LOCATION_ANALYZER_NAME,
    slot: slot,
    reconstructed: processStringConcatenation(argument.node),
    taint: taint,
  };
  return {
    filePath: args.filePath,
    analyzerName: LOCATION_ANALYZER_NAME,
    value: args.source.slice(node.start, node.end),
    start: node.loc.start,
    end: node.loc.end,
    leads: [lead],
  };
}

const locationAnalyzerBuilder = (
  args: AnalyzerParams,
  matchesReturn: AnalyzerMatch[],
): Visitor => {
  // `location = v`, `window.location = v` : l'URL entière. `location.href = v` : idem ;
  // `location.hash = v` et les autres composants : un fragment de l'URL courante.
  const handleAssignment = (path: NodePath<t.AssignmentExpression>) => {
    const node = path.node;
    if (!isLocated(node)) return;
    const left = node.left;
    const isPage = isPageLocation(left);
    const isComponent = isMemberLike(left) && isLocationAssignment(left);
    if (!isPage && !isComponent) return;
    const replacesWholeUrl =
      isPage ||
      (isMemberLike(left) &&
        WHOLE_URL_PROPERTIES.includes(assignedPropertyName(left) ?? ""));

    const match = buildLocationMatch(
      args,
      node,
      path.get("right"),
      path,
      { kind: "assignment-expression-right" },
      replacesWholeUrl,
    );
    if (match) matchesReturn.push(match);
  };

  // `location.assign(v)`, `location.replace(v)` : l'URL entière.
  const handleCall = (
    path: NodePath<t.CallExpression | t.OptionalCallExpression>,
  ) => {
    const node = path.node;
    if (!isLocated(node) || !isLocationNavigationCall(node)) return;
    const argument = path.get("arguments")[0];
    if (!argument || argument.isSpreadElement()) return;

    const match = buildLocationMatch(
      args,
      node,
      argument,
      path,
      { kind: "call-argument", index: 0 },
      true,
    );
    if (match) matchesReturn.push(match);
  };

  return {
    AssignmentExpression: handleAssignment,
    CallExpression: handleCall,
    OptionalCallExpression: handleCall,
  };
};

export { locationAnalyzerBuilder };
