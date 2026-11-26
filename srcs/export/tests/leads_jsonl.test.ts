/**
 * @desc leads_jsonl.test.ts : l'export de la file en lignes JSON, sur une base jetable.
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  assertIsolated,
  enterTempProject,
  seedCorpus,
} from "../../db/tests/seed";

const root = await enterTempProject();
const corpus = join(root, "corpus");
mkdirSync(corpus);
writeFileSync(
  join(corpus, "app.js"),
  "document.body.innerHTML = location.hash;\nfunction f(x) { document.body.innerHTML = x; }\n",
);
const { writeLeadsJsonl } = await import("../leads_jsonl");
const queue = await import("../../db/queue");
const judgeDb = await import("../../db/judge");
await assertIsolated();
await seedCorpus(corpus);

/** Les parties d'une ligne que les tests lisent par chemin. */
type ExportedLead = Record<string, unknown> & {
  schema: number;
  lead: Record<string, unknown>;
  location: Record<string, unknown> & { sha256: string; column: unknown };
};

describe("export/writeLeadsJsonl", () => {
  it("écrit une ligne JSON par lead de la file", async () => {
    const out = join(root, "leads.jsonl");
    const count = await writeLeadsJsonl(out, "promising");
    const lines = readFileSync(out, "utf8").trim().split("\n");
    expect(count).toBe(
      queue
        .listLeads()
        .filter((r) => ["SOURCE_REACHED", "MIXED"].includes(r.verdict ?? ""))
        .length,
    );
    expect(count).toBeGreaterThan(0);
    expect(lines).toHaveLength(count);
    const first = JSON.parse(lines[0] as string) as ExportedLead;
    expect(Object.keys(first).sort()).toEqual(
      [
        "asset",
        "code",
        "generated_at",
        "human",
        "judgements",
        "lead",
        "live",
        "location",
        "schema",
        "scope",
      ].sort(),
    );
    expect(first.schema).toBe(2);
    expect(new Date(String(first.generated_at)).toISOString()).toBe(
      first.generated_at,
    );
    expect(Object.keys(first.location).sort()).toEqual([
      "column",
      "end_column",
      "end_line",
      "line",
      "sha256",
    ]);
    expect(first.location.end_line).toBeGreaterThanOrEqual(
      Number(first.location.line),
    );
    expect(first.human).toEqual({ score: null, note: null, reviewed_at: null });
    expect(Object.keys(first.lead)).toContain("expectation");
    expect(Object.keys(first.lead).sort()).toEqual(
      [
        "analyzer",
        "carrier",
        "classes",
        "dedup_key",
        "duplicate_of",
        "expectation",
        "id",
        "kind",
        "method",
        "pattern",
        "priority",
        "reconstructed",
        "sources",
        "verdict",
      ].sort(),
    );
    expect(first.location.sha256).toMatch(/^[0-9a-f]{64}$/);
    expect(first.location.column).toBeTypeOf("number");
    expect(first.asset).toEqual({
      url: null,
      hostname: null,
      file_path: join(corpus, "app.js"),
      referrer: null,
      timestamp: null,
      source: "dir",
    });
    expect(first.code).toEqual({
      encoding: "zstd+base64",
      data: expect.any(String),
    });
    const code = (first.code as { data: string }).data;
    expect(
      new TextDecoder().decode(
        Bun.zstdDecompressSync(Buffer.from(code, "base64")),
      ),
    ).toBe(readFileSync(join(corpus, "app.js"), "utf8"));
    expect(first.scope).toEqual({ in_scope: null });
    expect(first.human).toEqual({ score: null, note: null, reviewed_at: null });
    expect(first.live).toEqual({ verdict: null, finished_at: null });
  });

  it("exporte aussi un lead sans source atteinte jugé HIGH, avec son jugement", async () => {
    const other = queue
      .listLeads({ showInventory: true, showLiteral: true })
      .find((r) => !["SOURCE_REACHED", "MIXED"].includes(r.verdict ?? ""));
    expect(other).toBeDefined();
    if (!other) return;
    judgeDb.saveJudgement({
      leadId: other.id,
      cls: other.classes[0] as string,
      score: "HIGH",
      confidence: 0.9,
      probabilities: { HIGH: 0.9 },
      model: "test",
    });
    const out = join(root, "judged.jsonl");
    await writeLeadsJsonl(out, "promising");
    const rows = readFileSync(out, "utf8")
      .trim()
      .split("\n")
      .map(
        (l) => JSON.parse(l) as { lead: { id: number }; judgements: unknown[] },
      );
    expect(rows.find((r) => r.lead.id === other.id)?.judgements).toEqual([
      {
        class: other.classes[0],
        score: "HIGH",
        confidence: 0.9,
        model: "test",
        reject_reason: null,
      },
    ]);
  });

  it("renseigne in_scope depuis program_rules.yaml quand le fichier a un hostname", async () => {
    writeFileSync(
      join(root, "program_rules.yaml"),
      `raw:\n  scope:\n    in_scope:\n      - { asset: "app.example.com", type: web_application, criticality: null }\n    out_of_scope: []\n`,
    );
    const { saveFileScan } = await import("../../db/scan");
    const { analyzeSource, sourceOfName } =
      await import("../../analyze/analyzer");
    for (const hostname of ["app.example.com", "other.example.com"]) {
      const text = `var ${hostname.split(".")[0]} = location.hash;\ndocument.body.innerHTML = ${hostname.split(".")[0]};\n`;
      saveFileScan({
        url: `https://${hostname}/m.js`,
        filePath: null,
        hostname,
        referrer: null,
        timestamp: null,
        source: "katana",
        sha256: hostname,
        status: "ok",
        content: text,
        matches: analyzeSource(sourceOfName(`https://${hostname}/m.js`, text)),
      });
    }
    const out = join(root, "scope.jsonl");
    await writeLeadsJsonl(out, "promising");
    const rows = readFileSync(out, "utf8")
      .trim()
      .split("\n")
      .map(
        (l) =>
          JSON.parse(l) as {
            asset: { hostname: string | null };
            scope: { in_scope: boolean | null };
          },
      );
    const scopeOf = (h: string | null) => [
      ...new Set(
        rows.filter((r) => r.asset.hostname === h).map((r) => r.scope.in_scope),
      ),
    ];
    expect(scopeOf("app.example.com")).toEqual([true]);
    expect(scopeOf("other.example.com")).toEqual([false]);
    expect(scopeOf(null)).toEqual([null]);
  });

  it("selon --export-select : all écrit toute la file, judged garde IN_DEPTH et écarte REJECT", async () => {
    const { saveFileScan } = await import("../../db/scan");
    const { analyzeSource, sourceOfName } =
      await import("../../analyze/analyzer");
    for (const name of ["deep", "rejected"]) {
      const text = `function ${name}(x) { document.body.innerHTML = x; }\n`;
      saveFileScan({
        url: `https://${name}.example.com/m.js`,
        filePath: null,
        hostname: `${name}.example.com`,
        referrer: null,
        timestamp: null,
        source: "katana",
        sha256: name,
        status: "ok",
        content: text,
        matches: analyzeSource(
          sourceOfName(`https://${name}.example.com/m.js`, text),
        ),
      });
    }
    const everything = queue.listLeads({
      showInventory: true,
      showRejected: true,
      showReviewed: true,
    });
    const unjudged = everything.filter((r) => r.judgements.length === 0);
    const deep = unjudged.find(
      (r) => !["SOURCE_REACHED", "MIXED"].includes(r.verdict ?? ""),
    );
    const rejected = unjudged.find((r) => r !== deep);
    expect(deep && rejected).toBeTruthy();
    for (const [row, score] of [
      [deep, "IN_DEPTH"],
      [rejected, "REJECT"],
    ] as const) {
      judgeDb.saveJudgement({
        leadId: (row as { id: number }).id,
        cls: (row as { classes: string[] }).classes[0] as string,
        score,
        confidence: 0.9,
        probabilities: { [score]: 0.9 },
        model: "test",
      });
    }
    const idsOf = async (select: "all" | "promising" | "judged") => {
      const out = join(root, `${select}.jsonl`);
      await writeLeadsJsonl(out, select);
      return readFileSync(out, "utf8")
        .trim()
        .split("\n")
        .map((l) => (JSON.parse(l) as { lead: { id: number } }).lead.id);
    };
    const all = await idsOf("all");
    const judged = await idsOf("judged");
    expect(all).toHaveLength(everything.length);
    expect(judged).toContain((deep as { id: number }).id);
    expect(judged).not.toContain((rejected as { id: number }).id);
    expect(await idsOf("promising")).not.toContain((deep as { id: number }).id);
  });
});
