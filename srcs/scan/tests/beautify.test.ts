/**
 * @author [A likely boring stuff made by] Shevek
 * @desc beautify.test.ts : la mise en forme commune aux trois sources de JS.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { enterTempProject } from "../../db/tests/seed";

const root = await enterTempProject();
const { beautify, parserFor } = await import("../beautify");
const { dirEntries } = await import("../sources/dir");

const MINIFIED = "var x=location.hash;document.body.innerHTML=x;";

describe("beautify", () => {
  it("met un fichier minifié sur plusieurs lignes", async () => {
    const out = await beautify(MINIFIED);
    expect(out.split("\n").length).toBeGreaterThan(2);
  });

  it("rend le même texte quelle que soit la mise en page d'origine", async () => {
    const spread = "var x = location.hash;\n\ndocument.body.innerHTML = x;\n";
    expect(await beautify(spread)).toBe(await beautify(MINIFIED));
  });

  it("conserve les commentaires", async () => {
    const out = await beautify("/* garde */var a=1;// fin\nvar b=2;");
    expect(out).toContain("/* garde */");
    expect(out).toContain("// fin");
  });

  it("rend le même texte au second passage", async () => {
    const once = await beautify(MINIFIED);
    expect(await beautify(once)).toBe(once);
  });

  it("rend le code tel quel quand il ne se laisse pas parser", async () => {
    expect(await beautify("var x = ;;{")).toBe("var x = ;;{");
  });

  it("choisit le parseur TypeScript pour .ts et .tsx", async () => {
    expect(parserFor("a/b.ts")).toBe("typescript");
    expect(parserFor("a/b.TSX")).toBe("typescript");
    expect(parserFor("a/b.js")).toBe("babel");
    const out = await beautify(
      "const x:number=1;let y:string='a'",
      "typescript",
    );
    expect(out).toContain("const x: number = 1;");
  });

  it("beautifie le contenu d'un dossier à la lecture", async () => {
    const dir = join(root, "corpus");
    mkdirSync(dir);
    writeFileSync(join(dir, "min.js"), MINIFIED);
    const entries = await dirEntries(dir);
    expect(entries).toHaveLength(1);
    expect(await entries[0]?.read()).toBe(await beautify(MINIFIED));
  });
});
