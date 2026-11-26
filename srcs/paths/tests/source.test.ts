/**
 * @author [A likely boring stuff made by] Shevek
 * @desc source.test.ts : le texte d'un lead et le contexte de son dossier viennent de la base, même
 *       quand le fichier a disparu du disque.
 */
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  assertIsolated,
  enterTempProject,
  seedCorpus,
} from "../../db/tests/seed";

const root = await enterTempProject();
const corpus = join(root, "corpus");
const text = "var x = location.hash;\ndocument.body.innerHTML = x;\n";
mkdirSync(corpus);
writeFileSync(join(corpus, "a.js"), text);
await seedCorpus(corpus);
rmSync(corpus, { recursive: true });

const { listLeadsToJudge } = await import("../../db/judge");
const { readLeadSource } = await import("../source");
const { buildCase } = await import("../../judge/case/build");
const { toJudgeRequest } = await import("../../judge/judge");
const { WORDING } = await import("../../judge/wording");

describe("source d'un lead", () => {
  it("restitue le fichier scanné après sa disparition du disque", async () => {
    await assertIsolated();
    const lead = listLeadsToJudge("XSS")[0]!;
    const source = readLeadSource(lead.id);
    expect(source?.text).toBe(text);
    expect(source?.file).toBe(join(corpus, "a.js"));
  });

  it("met le code du fichier dans le dossier du juge", () => {
    const lead = listLeadsToJudge("XSS")[0]!;
    const dossier = buildCase(toJudgeRequest(lead), "XSS", WORDING);
    expect(dossier).toContain("document.body.innerHTML = x;");
  });

  it("renvoie null pour un lead inconnu", () => {
    expect(readLeadSource(999999)).toBeNull();
  });
});
