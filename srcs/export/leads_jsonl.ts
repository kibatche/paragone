/**
 * @desc leads_jsonl.ts : écrit en lignes JSON, une par lead, les leads de la file de triage que
 *       `--export-select` retient, dans l'ordre de la file (sans doublons ni littéraux ; `all` lève en plus
 *       les masques d'inventaire, de rejetés et de revus). Le schéma est fixe et
 *       versionné : toutes les clés sont toujours présentes, une donnée inconnue vaut `null` (`[]`
 *       pour une liste), de sorte qu'un consommateur lit sans branchement. Format lu par les outils
 *       qui orchestrent paragone.
 */
import { writeFileSync } from "node:fs";
import { config } from "../config/config";
import type { ExportSelect } from "../config/constants";
import { getLeadAsset } from "../db/asset";
import { getLeadContentCompressed } from "../db/content";
import { getLead, listLeads } from "../db/queue";
import { listLeadRuns } from "../db/runs";
import type { LeadDetail, ListRow, Run } from "../db/types";
import { RulesError, readSimpleRules, type SimpleRules } from "../rules/rules";
import { isInScope } from "../rules/scope";

/** Version du schéma d'une ligne ; elle change quand une clé change de sens, apparaît ou disparaît. */
export const EXPORT_SCHEMA = 2;

/** Verdicts de taint exportés : une source est atteinte. */
const TAINT_VERDICTS: ReadonlySet<string> = new Set([
  "SOURCE_REACHED",
  "MIXED",
]);

/** Scores de Jev qui rendent un lead prometteur, quel que soit le verdict de taint. */
const PROMISING_SCORES: ReadonlySet<string> = new Set(["HIGH", "MEDIUM"]);

/** Scores de Jev qui retiennent un lead : tous sauf REJECT. */
const KEPT_SCORES: ReadonlySet<string> = new Set([
  "HIGH",
  "MEDIUM",
  "IN_DEPTH",
]);

/** Le fichier d'un lead : son contenu entier en zstd puis base64, que les numéros de ligne désignent. */
function codeOf(leadId: number): { encoding: string; data: string } | null {
  const compressed = getLeadContentCompressed(leadId);
  return compressed === undefined
    ? null
    : {
        encoding: "zstd+base64",
        data: Buffer.from(compressed).toString("base64"),
      };
}

/** @brief Le hostname est dans le périmètre du programme ; null sans hostname ou sans règles. */
function scopeOf(
  hostname: string | null,
  rules: SimpleRules | undefined,
): boolean | null {
  return hostname === null || rules === undefined
    ? null
    : isInScope(hostname, rules);
}

/** @brief Les règles du programme, undefined si le projet n'en a pas ; un fichier invalide remonte. */
async function readRulesIfAny(): Promise<SimpleRules | undefined> {
  try {
    return await readSimpleRules(config.paragone_project_path);
  } catch (error) {
    if (error instanceof RulesError && error.kind === "missing")
      return undefined;
    throw error;
  }
}

/** Les leads écrits selon `--export-select`. */
const SELECTORS: Record<ExportSelect, (row: ListRow) => boolean> = {
  all: () => true,
  promising: (row) =>
    TAINT_VERDICTS.has(row.verdict ?? "") ||
    row.judgements.some((j) => PROMISING_SCORES.has(j.score)),
  judged: (row) => row.judgements.some((j) => KEPT_SCORES.has(j.score)),
};

/** Quel que soit le mode, ni doublons ni littéraux. */
const ALWAYS_MASKED = { showDuplicates: false, showLiteral: false };

/** `all` lève en plus les masques d'inventaire, de rejetés et de revus. */
const ALL_UNMASKED = {
  showInventory: true,
  showRejected: true,
  showReviewed: true,
};

function isoDate(ms: number | null): string | null {
  return ms === null ? null : new Date(ms).toISOString();
}

/**
 * @brief Une ligne de l'export : le lead, sa position, sa provenance, ses jugements, la revue
 *        humaine et le dernier run live qui a rendu un verdict.
 * @param row Rang de file (`priority`) et `expectation` du lead, absents du détail.
 * @param generatedAt Instant de l'export, le même sur toutes les lignes.
 * @param runs Runs du lead, le plus récent en premier.
 */
function toRecord(
  detail: LeadDetail,
  row: Pick<ListRow, "priority" | "expectation">,
  runs: Run[],
  rules: SimpleRules | undefined,
  generatedAt: string,
) {
  const asset = getLeadAsset(detail.id);
  const taint = detail.lead.taint;
  const live = runs.find((run) => run.verdict !== null);
  return {
    schema: EXPORT_SCHEMA,
    generated_at: generatedAt,
    lead: {
      id: detail.id,
      kind: detail.kind,
      classes: detail.classes,
      analyzer: detail.lead.analyzerName,
      verdict: detail.verdict,
      sources: taint?.sources ?? [],
      carrier: taint?.sink?.carrierText ?? null,
      method: detail.lead.request?.method ?? null,
      pattern: detail.pattern,
      reconstructed: detail.reconstructed,
      dedup_key: detail.dedup_key,
      duplicate_of: detail.duplicate_of,
      priority: row.priority,
      expectation: row.expectation,
    },
    location: {
      line: detail.line,
      column: detail.column,
      end_line: detail.end_line,
      end_column: detail.end_column,
      sha256: detail.sha256,
    },
    asset: {
      url: asset?.url ?? null,
      hostname: asset?.hostname ?? null,
      file_path: asset?.file_path ?? null,
      referrer: asset?.referrer ?? null,
      timestamp: asset?.timestamp ?? null,
      source: asset?.source ?? null,
    },
    code: codeOf(detail.id),
    scope: { in_scope: scopeOf(asset?.hostname ?? null, rules) },
    judgements: detail.judgements.map((j) => ({
      class: j.class,
      score: j.score,
      confidence: j.confidence,
      model: j.model,
      reject_reason: j.reject_reason,
    })),
    human: {
      score: detail.human_score,
      note: detail.human_note,
      reviewed_at: isoDate(detail.reviewed_at),
    },
    live: {
      verdict: live?.verdict ?? null,
      finished_at: isoDate(live?.finished_at ?? null),
    },
  };
}

/** Taille d'une page de `listLeads`, plafond de cette fonction. */
const PAGE_SIZE = 1000;

/**
 * @brief Écrit dans `path`, en remplaçant son contenu, les leads de la file que `select` retient.
 * @throws si le fichier de règles du programme existe et n'est pas valide.
 * @return Le nombre de leads écrits.
 */
export async function writeLeadsJsonl(
  path: string,
  select: ExportSelect,
): Promise<number> {
  const rules = await readRulesIfAny();
  const generatedAt = new Date().toISOString();
  let lines = "";
  let count = 0;
  for (let offset = 0; ; offset += PAGE_SIZE) {
    const page = listLeads({
      limit: PAGE_SIZE,
      offset,
      ...ALWAYS_MASKED,
      ...(select === "all" ? ALL_UNMASKED : {}),
    });
    for (const row of page.filter(SELECTORS[select])) {
      const detail = getLead(row.id);
      if (!detail) continue;
      count++;
      lines += `${JSON.stringify(toRecord(detail, row, listLeadRuns(row.id), rules, generatedAt))}\n`;
    }
    if (page.length < PAGE_SIZE) break;
  }
  writeFileSync(path, lines);
  return count;
}
