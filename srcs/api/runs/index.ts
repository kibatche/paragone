/**
 * @author [A likely boring stuff made by] Shevek
 * @desc runs/index.ts : Routes des campagnes et des runs : un moteur externe ouvre une campagne, ouvre un
 *       run par lead, le clôt par un verdict de l'enum fermé ; un run clos ne change plus.
 */

import { Elysia } from "elysia";
import { API_PREFIX } from "../../config/constants";
import {
  closeRun,
  createCampaign,
  getCampaign,
  listCampaignRuns,
  listLeadRuns,
  openRun,
  outcomeFault,
} from "../../db/runs";
import { getLead } from "../../db/queue";
import { CommonModel } from "../common/model";
import { RunsModel } from "./model";

const campaignNotFound = { error: "campagne introuvable" };
const leadNotFound = { error: "lead introuvable" };

export const runs = new Elysia({ prefix: API_PREFIX, name: "api.runs" })
  .post(
    "/campaigns",
    ({ body }) => ({
      id: createCampaign(body.filter, body.preset ?? null, body.origin),
    }),
    {
      body: RunsModel.campaignBody,
      response: RunsModel.created,
      detail: {
        tags: ["runs"],
        summary: "Ouvre une campagne de tests en live.",
      },
    },
  )
  .get(
    "/campaigns/:id",
    ({ params, status }) => {
      const found = getCampaign(params.id);
      if (!found) return status(404, campaignNotFound);
      return { ...found, runs: listCampaignRuns(found.id) };
    },
    {
      params: RunsModel.campaignId,
      response: { 200: RunsModel.campaign, 404: CommonModel.error },
      detail: {
        tags: ["runs"],
        summary: "Une campagne et ses runs : l'avancement se lit ici.",
      },
    },
  )
  .post(
    "/runs",
    ({ body, status }) => {
      const opened = openRun(body);
      if (opened === "campaign") return status(404, campaignNotFound);
      if (opened === "lead") return status(404, leadNotFound);
      return { id: opened };
    },
    {
      body: RunsModel.runBody,
      response: {
        200: RunsModel.created,
        404: CommonModel.error,
      },
      detail: {
        tags: ["runs"],
        summary: "Ouvre le run d'un lead au statut `running`.",
      },
    },
  )
  .patch(
    "/runs/:id",
    ({ params, body, status }) => {
      const fault = outcomeFault(body);
      if (fault) return status(422, { error: fault });
      const closed = closeRun(params.id, body);
      if (closed === "missing")
        return status(404, { error: "run introuvable" });
      if (closed === "closed")
        return status(409, { error: "run déjà clos : il ne change plus" });
      return closed;
    },
    {
      params: RunsModel.runId,
      body: RunsModel.outcomeBody,
      response: {
        200: RunsModel.run,
        404: CommonModel.error,
        409: CommonModel.error,
        422: CommonModel.error,
      },
      detail: {
        tags: ["runs"],
        summary: "Clôt un run : statut terminal, verdict et motif si `done`.",
      },
    },
  )
  .get(
    "/lead/:id/runs",
    ({ params, status }) =>
      getLead(params.id) ? listLeadRuns(params.id) : status(404, leadNotFound),
    {
      params: CommonModel.id,
      response: { 200: RunsModel.runs, 404: CommonModel.error },
      detail: {
        tags: ["runs"],
        summary:
          "L'historique des tests en live d'un lead, le plus récent d'abord.",
      },
    },
  );
