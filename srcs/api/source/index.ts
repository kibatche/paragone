/**
 * @author [A likely boring stuff made by] Shevek
 * @desc source/index.ts : Routes du code source : son texte, par lead ou par fichier, et son ouverture dans l'éditeur
 *       local. Le client n'envoie qu'un identifiant de lead, jamais un chemin.
 */

import { Elysia } from "elysia";
import { materializeLeadSource } from "../../paths/materialize";
import { readFileSource, readLeadSource } from "../../paths/source";
import { CommonModel } from "../common/model";
import { API_PREFIX } from "../../config/constants";
import { openInEditor } from "../utils/editor";
import { SourceModel } from "./model";

const notFound = { error: "lead ou fichier introuvable" };

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export const source = new Elysia({ prefix: API_PREFIX, name: "api.source" })
  .get(
    "/source",
    ({ query, status }) => {
      if ((query.id === undefined) === (query.file === undefined))
        return status(400, { error: "`id` (lead) ou `file`, l'un des deux" });
      try {
        const found =
          query.id !== undefined
            ? readLeadSource(query.id)
            : readFileSource(query.file!);
        return found ?? status(404, notFound);
      } catch (error) {
        return status(404, { error: messageOf(error) });
      }
    },
    {
      query: SourceModel.query,
      response: {
        200: SourceModel.source,
        400: CommonModel.error,
        404: CommonModel.error,
      },
      detail: {
        tags: ["source"],
        summary:
          "Le fichier source entier, par lead (avec la ligne de son match) ou par fichier.",
      },
    },
  )
  .post(
    "/lead/:id/open",
    async ({ params, request, status }) => {
      if (!request.headers.get("content-type")?.startsWith("application/json"))
        return status(415, { error: "Content-Type application/json requis" });
      try {
        const target = materializeLeadSource(params.id);
        if (!target) return status(404, notFound);
        await openInEditor(target.path, target.line, target.column);
        return { ok: true as const };
      } catch (error) {
        console.error(error);
        return status(500, { error: messageOf(error) });
      }
    },
    {
      params: CommonModel.id,
      response: {
        200: CommonModel.ok,
        404: CommonModel.error,
        415: CommonModel.error,
        500: CommonModel.error,
      },
      detail: {
        tags: ["source"],
        summary:
          "Ouvre le contenu stocké du fichier du lead dans l'éditeur local, à sa ligne.",
        description:
          "Le `Content-Type: application/json` est exigé : il écarte un envoi de formulaire fait par une autre page.",
      },
    },
  );
