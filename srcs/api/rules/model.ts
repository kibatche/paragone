/**
 * @author [A likely boring stuff made by] Shevek
 * @desc rules/model.ts : Schéma de la réponse de `/api/rules` : les règles du programme sous forme simplifiée.
 */

import { t } from "elysia";

export const RulesModel = {
  rules: t.Object({
    file: t.String({ description: "Fichier program_rules.yaml lu." }),
    name: t.Nullable(t.String()),
    platform: t.Nullable(t.String()),
    scope: t.Object({
      in_scope: t.Array(
        t.Object({
          asset: t.String(),
          type: t.String(),
          criticality: t.Nullable(t.String()),
        }),
      ),
      out_of_scope: t.Array(t.String()),
    }),
    prohibited: t.Array(t.String()),
    rate_limit: t.Nullable(t.String()),
    user_agent: t.Nullable(t.String()),
    accounts: t.Nullable(t.String()),
    non_qualifying: t.Array(t.String()),
    skip: t.Array(t.String()),
    exclusions: t.Array(t.Object({ rule: t.String(), reason: t.String() })),
  }),
} as const;
