/**
 * @author [A likely boring stuff made by] kbtch_ + Shevek
 * @desc rules.ts : lit le `program_rules.yaml` du programme et en tire la forme simplifiée qu'un testeur
 *       consulte : scope, interdits, débit, user-agent, comptes, non-qualifiants, `skip`, exclusions.
 *       Le scope borne ce qu'un testeur a le droit de toucher : un fichier qui s'écarte du gabarit est
 *       refusé en nommant le champ, jamais lu à moitié.
 */

import { dirname, join } from "node:path";
import { parse as parseYaml } from "yaml";
import * as z from "zod";
import { isFile } from "../path_utils/path_utils";

export const RULES_FILE_NAME = "program_rules.yaml";

const text = z.string().min(1);
/** Un champ facultatif : absent, `null` ou vide veulent tous dire « non renseigné ». */
const optionalText = z
  .string()
  .nullish()
  .transform((value) => value?.trim() || null);
const texts = z.array(text).default([]);

const ProgramRulesSchema = z.object({
  raw: z.object({
    name: optionalText,
    platform: optionalText,
    scope: z.object({
      in_scope: z
        .array(
          z.object({ asset: text, type: text, criticality: text.nullable() }),
        )
        .min(1),
      out_of_scope: texts,
    }),
    rules: z
      .object({
        prohibited: texts,
        rate_limit: optionalText,
        accounts: optionalText,
      })
      .prefault({}),
    non_qualifying_vulnerability: texts,
    exclusions: z
      .record(z.string(), z.object({ rule: text, reason: text }))
      .default({}),
  }),
  derived: z
    .object({
      skip: texts,
      tool_config: z.object({ user_agent: optionalText }).prefault({}),
    })
    .prefault({}),
});

export interface SimpleRules {
  file: string;
  name: string | null;
  platform: string | null;
  scope: {
    in_scope: { asset: string; type: string; criticality: string | null }[];
    out_of_scope: string[];
  };
  prohibited: string[];
  rate_limit: string | null;
  user_agent: string | null;
  accounts: string | null;
  non_qualifying: string[];
  skip: string[];
  exclusions: { rule: string; reason: string }[];
}

/** @brief Fichier absent (`missing`) ou illisible, mal formé ou hors gabarit (`invalid`). */
export class RulesError extends Error {
  constructor(
    readonly kind: "missing" | "invalid",
    message: string,
  ) {
    super(message);
  }
}

/** @brief Le fichier de règles du dossier `start` ou du plus proche de ses parents qui en a un. */
export function findRulesFile(start: string): string | undefined {
  let dir = start;
  for (;;) {
    const candidate = join(dir, RULES_FILE_NAME);
    if (isFile(candidate)) return candidate;
    const parent = dirname(dir);
    if (parent === dir) return undefined;
    dir = parent;
  }
}

function describeIssues(error: z.ZodError): string {
  return error.issues
    .map((issue) => `${issue.path.join(".") || "(racine)"} : ${issue.message}`)
    .join(" ; ");
}

/**
 * @brief Les règles simplifiées du programme dont `start` est le dossier, ou un sous-dossier.
 * @throws RulesError si aucun fichier n'est trouvé, ou si celui qui l'est n'est pas du YAML valide au gabarit.
 */
export async function readSimpleRules(start: string): Promise<SimpleRules> {
  const file = findRulesFile(start);
  if (!file)
    throw new RulesError(
      "missing",
      `${RULES_FILE_NAME} introuvable dans ${start} ni dans ses parents.`,
    );
  let document: unknown;
  try {
    document = parseYaml(await Bun.file(file).text());
  } catch (error) {
    throw new RulesError(
      "invalid",
      `${file} n'est pas un YAML lisible : ${error instanceof Error ? error.message : error}`,
    );
  }
  const parsed = ProgramRulesSchema.safeParse(document);
  if (!parsed.success)
    throw new RulesError(
      "invalid",
      `${file} s'écarte du gabarit : ${describeIssues(parsed.error)}`,
    );
  const { raw, derived } = parsed.data;
  return {
    file,
    name: raw.name,
    platform: raw.platform,
    scope: raw.scope,
    prohibited: raw.rules.prohibited,
    rate_limit: raw.rules.rate_limit,
    user_agent: derived.tool_config.user_agent,
    accounts: raw.rules.accounts,
    non_qualifying: raw.non_qualifying_vulnerability,
    skip: derived.skip,
    exclusions: Object.values(raw.exclusions),
  };
}
