/**
 * @author [A likely boring stuff made by] Shevek
 * @desc runs/model.ts : Schémas des routes des campagnes et des runs : tests en live d'un lead par un moteur externe.
 */

import { t } from "elysia";
import {
  CAMPAIGN_ORIGINS,
  LIVE_VERDICTS,
  RUN_STATUSES,
} from "../../db/constants";
import { CommonModel, oneOf } from "../common/model";

const count = (description: string) => t.Integer({ minimum: 0, description });

const run = t.Object({
  id: t.Number(),
  campaign_id: t.Number(),
  lead_id: t.Number(),
  class: t.String(),
  profile: t.String(),
  model: t.String(),
  tools: t.Array(t.String()),
  max_iterations: t.Number(),
  run_budget_seconds: t.Number(),
  context_chars: t.Number(),
  started_at: t.Number(),
  finished_at: t.Nullable(t.Number()),
  status: oneOf(RUN_STATUSES),
  verdict: t.Nullable(oneOf(LIVE_VERDICTS)),
  reason: t.Nullable(t.String()),
  iterations: t.Nullable(t.Number()),
  duration_ms: t.Nullable(t.Number()),
  cost: t.Nullable(t.Number()),
});

const campaign = t.Object({
  id: t.Number(),
  filter: t.Record(t.String(), t.Any()),
  preset: t.Nullable(t.String()),
  origin: oneOf(CAMPAIGN_ORIGINS),
  created_at: t.Number(),
});

export const RunsModel = {
  campaignBody: t.Object({
    filter: t.Record(t.String(), t.Any(), {
      description:
        "Le filtre qui a choisi les leads, tel que le moteur l'a reçu.",
    }),
    preset: t.Optional(t.String()),
    origin: oneOf(CAMPAIGN_ORIGINS, {
      description: "La porte d'où part la campagne.",
    }),
  }),
  campaignId: t.Object({
    id: t.Numeric({ description: "Identifiant de la campagne." }),
  }),
  runId: t.Object({ id: t.Numeric({ description: "Identifiant du run." }) }),
  created: t.Object({ id: t.Number() }),
  campaign: t.Object({ ...campaign.properties, runs: t.Array(run) }),
  runBody: t.Object({
    campaign_id: t.Integer(),
    lead_id: t.Integer(),
    class: t.String({ minLength: 1 }),
    profile: t.String({ minLength: 1 }),
    model: t.String({ minLength: 1 }),
    tools: t.Array(t.String(), {
      description:
        "L'allowlist de tools de l'agent, telle que le code l'a posée.",
    }),
    max_iterations: t.Integer({ minimum: 1 }),
    run_budget_seconds: t.Integer({ minimum: 1 }),
    context_chars: count("Taille du message initial."),
  }),
  outcomeBody: t.Object({
    status: oneOf(
      RUN_STATUSES.slice(1) as unknown as readonly [string, ...string[]],
      {
        description:
          "Statut terminal. Seul `done` porte un verdict, de l'enum fermé, et un motif.",
      },
    ),
    verdict: t.Optional(oneOf(LIVE_VERDICTS)),
    reason: t.Optional(t.String()),
    iterations: t.Optional(count("Tours de l'agent.")),
    duration_ms: t.Optional(count("Durée du run.")),
    cost: t.Optional(t.Number({ minimum: 0 })),
  }),
  run,
  runs: t.Array(run),
  error: CommonModel.error,
} as const;
