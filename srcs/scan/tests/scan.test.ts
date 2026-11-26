/**
 * @author [A likely boring stuff made by] Shevek
 * @desc scan.test.ts : un fichier invalide en tant que JavaScript est consigné en erreur de parsing et
 *       n'interrompt pas le scan des fichiers suivants.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { assertIsolated, enterTempProject } from "../../db/tests/seed";

const root = await enterTempProject();
const corpus = join(root, "corpus");
mkdirSync(corpus);
writeFileSync(join(corpus, "a_duplicate.js"), "const a = 1;\nconst a = 2;\n");
writeFileSync(
  join(corpus, "b_valid.js"),
  "document.body.innerHTML = location.hash;\n",
);

const { setConfig } = await import("../../config/config");
const { ensureScan } = await import("../scan");

describe("scan : fichier invalide", () => {
  it("consigne la redéclaration en parse_error et scanne le fichier suivant", async () => {
    await assertIsolated();
    setConfig({
      analyzeDir: [corpus],
      analyzeJxscout: [],
      analyzeKatana: [],
      classes: ["xss"],
      batch: 1,
    });

    const summary = await ensureScan();

    expect(summary.parseErrors).toBe(1);
    expect(summary.scanned).toBe(1);
    expect(summary.addedLeads).toBeGreaterThan(0);
  });
});
