/**
 * @author [A likely boring stuff made by] Shevek
 * @desc rules.test.ts : lecture des règles d'un programme : forme simplifiée, remontée vers les parents,
 *       refus d'un fichier absent, mal formé ou hors gabarit.
 */
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { RulesError, readSimpleRules } from "../rules";

const VALID = `
raw:
  name: "Programme de test"
  platform: yeswehack
  reward_grid: { low: 1, high: 9 }
  scope:
    in_scope:
      - { asset: "https://app.test", type: web_application, criticality: CRITICAL }
    out_of_scope:
      - "Tout le reste"
  non_qualifying_vulnerability:
    - "Clickjacking"
  rules:
    prohibited: ["DoS"]
    rate_limit: "10 req/sec"
    accounts: "alias obligatoire"
  exclusions:
    premium:
      rule: "Accès premium"
      reason: "Faible impact"
derived:
  priority_targets:
    - { target: "https://app.test", why: "x", recon_entry: "y" }
  recon_checklist: ["[ ] a"]
  skip: ["Known issue"]
  tool_config:
    user_agent: "UA test"
`;

function program(yaml: string | undefined): string {
  const dir = mkdtempSync(join(tmpdir(), "paragone-rules-"));
  if (yaml !== undefined) writeFileSync(join(dir, "program_rules.yaml"), yaml);
  return dir;
}

async function refusal(start: string): Promise<RulesError> {
  const error = await readSimpleRules(start).catch((e: unknown) => e);
  expect(error).toBeInstanceOf(RulesError);
  return error as RulesError;
}

describe("readSimpleRules", () => {
  it("rend le strict utile à un testeur, sans récompense ni recon", async () => {
    const dir = program(VALID);
    const rules = await readSimpleRules(dir);
    expect(rules).toEqual({
      file: join(dir, "program_rules.yaml"),
      name: "Programme de test",
      platform: "yeswehack",
      scope: {
        in_scope: [
          {
            asset: "https://app.test",
            type: "web_application",
            criticality: "CRITICAL",
          },
        ],
        out_of_scope: ["Tout le reste"],
      },
      prohibited: ["DoS"],
      rate_limit: "10 req/sec",
      user_agent: "UA test",
      accounts: "alias obligatoire",
      non_qualifying: ["Clickjacking"],
      skip: ["Known issue"],
      exclusions: [{ rule: "Accès premium", reason: "Faible impact" }],
    });
    expect(JSON.stringify(rules)).not.toMatch(/reward|priority|recon/);
  });

  it("remonte vers les parents : un projet paragone peut loger dans le dossier du programme", async () => {
    const dir = program(VALID);
    const nested = join(dir, "sous", "projet");
    mkdirSync(nested, { recursive: true });
    expect((await readSimpleRules(nested)).file).toBe(
      join(dir, "program_rules.yaml"),
    );
  });

  it("les champs facultatifs absents valent vide ou null", async () => {
    const rules = await readSimpleRules(
      program(
        "raw:\n  scope:\n    in_scope:\n      - { asset: a, type: api, criticality: LOW }\n",
      ),
    );
    expect(rules).toMatchObject({
      name: null,
      prohibited: [],
      rate_limit: null,
      user_agent: null,
      skip: [],
      exclusions: [],
    });
  });

  it("refuse un YAML mal formé en nommant le fichier", async () => {
    const dir = program("raw: [oups\n");
    const error = await refusal(dir);
    expect(error.kind).toBe("invalid");
    expect(error.message).toContain(join(dir, "program_rules.yaml"));
  });

  it("refuse un scope hors gabarit en nommant le champ, au lieu de rendre un scope vide", async () => {
    const error = await refusal(
      program(
        "raw:\n  scope:\n    in_scope:\n      - { asset: a, type: api, severity: HIGH }\n",
      ),
    );
    expect(error.kind).toBe("invalid");
    expect(error.message).toContain("raw.scope.in_scope.0.criticality");
  });

  it("refuse un fichier sans scope", async () => {
    const error = await refusal(program("raw:\n  name: x\n"));
    expect(error.message).toContain("raw.scope");
  });

  it("signale l'absence de fichier", async () => {
    const error = await refusal(program(undefined));
    expect(error.kind).toBe("missing");
  });
});
