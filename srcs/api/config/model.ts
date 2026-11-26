/**
 * @author [A likely boring stuff made by] Shevek
 * @desc config/model.ts : Schémas de la configuration : le dossier, les classes et le lot que l'API lit et remplace.
 */

import { t } from "elysia";

const settings = {
  analyzeDir: t.Array(t.String(), {
    description: "Dossiers ou fichiers JS à scanner, en chemins absolus.",
  }),
  analyzeJxscout: t.Array(t.String(), {
    description: "Bases jxscout (db.sql) à scanner, en chemins absolus.",
  }),
  analyzeKatana: t.Array(t.String(), {
    description: "Sorties JSONL de katana à scanner, en chemins absolus.",
  }),
  classes: t.Array(t.String(), {
    minItems: 1,
    description:
      "Classes d'impact que le juge examine, sans tenir compte de la casse ; `all` les désigne toutes.",
  }),
  batch: t.Integer({
    minimum: 1,
    description: "Nombre de leads envoyés en parallèle au juge.",
  }),
};

export const ConfigModel = {
  view: t.Object(settings),
  body: t.Object(settings),
} as const;
