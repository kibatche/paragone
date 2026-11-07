/**
 * @author [A likely boring stuff made by] Shevek
 * @desc rules/index.ts : Route `/api/rules` : les règles du programme servi, sous forme simplifiée.
 */

import { Elysia } from "elysia";
import { API_PREFIX } from "../../config/constants";
import { getProjectInfo } from "../../db/db";
import { RulesError, readSimpleRules } from "../../rules/rules";
import { CommonModel } from "../common/model";
import { RulesModel } from "./model";

export const rules = new Elysia({ prefix: API_PREFIX, name: "api.rules" }).get(
  "/rules",
  async ({ status }) => {
    try {
      return await readSimpleRules(getProjectInfo().root);
    } catch (error) {
      if (!(error instanceof RulesError)) throw error;
      return status(error.kind === "missing" ? 404 : 422, {
        error: error.message,
      });
    }
  },
  {
    response: {
      200: RulesModel.rules,
      404: CommonModel.error,
      422: CommonModel.error,
    },
    detail: {
      tags: ["rules"],
      summary: "Les règles du programme : scope, interdits, débit, exclusions.",
      description:
        "Lues dans program_rules.yaml, dans le dossier du projet ou le plus proche de ses parents qui en a un. Ni grille de récompense, ni cibles prioritaires, ni checklist de recon.",
    },
  },
);
