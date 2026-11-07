/**
 * @author [A likely boring stuff made by] kbtch_ + Shevek
 * @desc runs.ts : campagnes de tests en live et leurs runs dans findings.db. Un moteur externe les ouvre
 *       et les clôt par l'API ; un run clos ne change plus.
 */

import { LIVE_VERDICTS, RUN_STATUSES } from "./constants";
import { getDatabase, withContext } from "./db";
import type { Campaign, Run, RunOutcome, RunRow, RunStart } from "./types";

interface CampaignRow extends Omit<Campaign, "filter"> {
  filter: string;
}

function toRun(row: RunRow): Run {
  return { ...row, tools: JSON.parse(row.tools) as string[] };
}

function toCampaign(row: CampaignRow): Campaign {
  return { ...row, filter: JSON.parse(row.filter) as Record<string, unknown> };
}

/** @brief Enregistre une campagne et rend son identifiant. */
export function createCampaign(
  filter: Record<string, unknown>,
  preset: string | null,
  origin: string,
): number {
  return withContext("createCampaign", origin, () => {
    const row = getDatabase()
      .query<{ id: number }, [string, string | null, string, number]>(
        `INSERT INTO campaigns (filter, preset, origin, created_at)
         VALUES (?, ?, ?, ?) RETURNING id`,
      )
      .get(JSON.stringify(filter), preset, origin, Date.now());
    if (!row) throw new Error("aucune ligne insérée");
    return row.id;
  });
}

/** @brief Une campagne, ou `undefined` si l'identifiant est inconnu. */
export function getCampaign(id: number): Campaign | undefined {
  const row = getDatabase()
    .query<CampaignRow, [number]>("SELECT * FROM campaigns WHERE id = ?")
    .get(id);
  return row ? toCampaign(row) : undefined;
}

/** @brief Les runs d'une campagne, dans l'ordre d'ouverture. */
export function listCampaignRuns(campaignId: number): Run[] {
  return getDatabase()
    .query<RunRow, [number]>(
      "SELECT * FROM runs WHERE campaign_id = ? ORDER BY id",
    )
    .all(campaignId)
    .map(toRun);
}

/** @brief Les runs d'un lead, le plus récent en premier. */
export function listLeadRuns(leadId: number): Run[] {
  return getDatabase()
    .query<RunRow, [number]>(
      "SELECT * FROM runs WHERE lead_id = ? ORDER BY id DESC",
    )
    .all(leadId)
    .map(toRun);
}

/** @brief Un run, ou `undefined` si l'identifiant est inconnu. */
export function getRun(id: number): Run | undefined {
  const row = getDatabase()
    .query<RunRow, [number]>("SELECT * FROM runs WHERE id = ?")
    .get(id);
  return row ? toRun(row) : undefined;
}

function exists(table: "campaigns" | "leads", id: number): boolean {
  return (
    getDatabase()
      .query<{ found: number }, [number]>(
        `SELECT 1 AS found FROM ${table} WHERE id = ?`,
      )
      .get(id) !== null
  );
}

/**
 * @brief Ouvre un run au statut `running`.
 * @return L'identifiant du run, ou le nom de la référence inconnue.
 */
export function openRun(start: RunStart): number | "campaign" | "lead" {
  if (!exists("campaigns", start.campaign_id)) return "campaign";
  if (!exists("leads", start.lead_id)) return "lead";
  return withContext("openRun", `lead ${start.lead_id}`, () => {
    const row = getDatabase()
      .query<{ id: number }, (string | number)[]>(
        `INSERT INTO runs (campaign_id, lead_id, class, profile, model, tools, max_iterations,
           run_budget_seconds, context_chars, started_at, status)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'running') RETURNING id`,
      )
      .get(
        start.campaign_id,
        start.lead_id,
        start.class,
        start.profile,
        start.model,
        JSON.stringify(start.tools),
        start.max_iterations,
        start.run_budget_seconds,
        start.context_chars,
        Date.now(),
      );
    if (!row) throw new Error("aucune ligne insérée");
    return row.id;
  });
}

/**
 * @brief Vérifie qu'une clôture est cohérente : un statut terminal, un verdict de l'enum fermé et un
 *        motif non vide si et seulement si le statut est `done`.
 * @return Le défaut trouvé, ou `undefined`.
 */
export function outcomeFault(outcome: RunOutcome): string | undefined {
  const known: readonly string[] = RUN_STATUSES;
  if (!known.includes(outcome.status) || outcome.status === "running")
    return `statut terminal attendu parmi ${RUN_STATUSES.slice(1).join(", ")}`;
  if (outcome.status !== "done")
    return outcome.verdict === undefined
      ? undefined
      : `un run au statut ${outcome.status} ne porte pas de verdict`;
  const verdicts: readonly string[] = LIVE_VERDICTS;
  if (outcome.verdict === undefined || !verdicts.includes(outcome.verdict))
    return `un run terminé porte un verdict parmi ${LIVE_VERDICTS.join(", ")}`;
  if (!outcome.reason?.trim()) return "un run terminé porte un motif non vide";
  return undefined;
}

/**
 * @brief Clôt un run ouvert.
 * @return Le run clos, `"missing"` si l'identifiant est inconnu, `"closed"` si le run l'est déjà.
 * @throws si la clôture est incohérente (voir `outcomeFault`).
 */
export function closeRun(
  id: number,
  outcome: RunOutcome,
): Run | "missing" | "closed" {
  const fault = outcomeFault(outcome);
  if (fault) throw new Error(`Error [closeRun]: ${fault}`);
  const current = getRun(id);
  if (!current) return "missing";
  if (current.status !== "running") return "closed";
  withContext("closeRun", `run ${id}`, () =>
    getDatabase()
      .query(
        `UPDATE runs SET status = ?, verdict = ?, reason = ?, iterations = ?, duration_ms = ?,
           cost = ?, finished_at = ? WHERE id = ? AND status = 'running'`,
      )
      .run(
        outcome.status,
        outcome.verdict ?? null,
        outcome.reason ?? null,
        outcome.iterations ?? null,
        outcome.duration_ms ?? null,
        outcome.cost ?? null,
        Date.now(),
        id,
      ),
  );
  return getRun(id) as Run;
}
