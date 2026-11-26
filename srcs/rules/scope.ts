/**
 * @author [A likely boring stuff made by] Shevek
 * @desc scope.ts : un hostname est-il dans le périmètre `in_scope` d'un programme ? Seuls les assets
 *       `in_scope` sont comparés ; `out_of_scope` est du texte libre, qu'aucun hostname ne confronte.
 */

import type { SimpleRules } from "./rules";

/** @brief L'hôte d'un asset (`https://app.test/x`, `*.test`, `app.test:8443`), en minuscules, sans port ni chemin. */
function hostOfAsset(asset: string): string {
  const withoutScheme = asset.trim().replace(/^[a-z][a-z0-9+.-]*:\/\//i, "");
  const host = withoutScheme.split(/[/?#]/)[0] ?? "";
  return host.replace(/:\d+$/, "").toLowerCase();
}

/** @brief `*.test` couvre `a.test` et `a.b.test`, pas `test` ; sans joker, l'hôte est exact. */
function matches(pattern: string, hostname: string): boolean {
  if (!pattern.startsWith("*.")) return pattern === hostname;
  return hostname.endsWith(pattern.slice(1));
}

/** @brief Vrai si `hostname` correspond à l'un des assets `in_scope` des règles. */
export function isInScope(
  hostname: string,
  rules: Pick<SimpleRules, "scope">,
): boolean {
  const host = hostname.toLowerCase();
  return rules.scope.in_scope.some(({ asset }) =>
    matches(hostOfAsset(asset), host),
  );
}
