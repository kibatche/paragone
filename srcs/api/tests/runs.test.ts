/**
 * @author [A likely boring stuff made by] Shevek
 * @desc runs.test.ts : routes des campagnes, des runs et des règles sur une base jetable : cycle de vie
 *       d'un run, verdict de l'enum fermé, run clos immuable, filtres `verdicts` et `untested`.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import {
  enterTempProject,
  seedCorpus,
  assertIsolated,
} from "../../db/tests/seed";

const root = await enterTempProject();
const corpus = join(root, "corpus");

const APP = [
  "document.body.innerHTML = location.hash;",
  "function load(id) {",
  "  return fetch(`/api/users/${id}/profile`);",
  "}",
  "",
].join("\n");
mkdirSync(corpus, { recursive: true });
writeFileSync(join(corpus, "app.js"), APP);
writeFileSync(
  join(root, "program_rules.yaml"),
  "raw:\n  scope:\n    in_scope:\n      - { asset: https://a.test, type: api, criticality: LOW }\n",
);

const { createApp } = await import("../app");
await assertIsolated();
const app = await createApp({ port: 0, host: "127.0.0.1", cors: [] });

interface Row {
  id: number;
  verdict: string | null;
}
interface RunJson {
  id: number;
  status: string;
  verdict: string | null;
  tools: string[];
  iterations: number | null;
  finished_at: number | null;
}
interface Failure {
  error: string;
}

async function call<T = unknown>(
  method: string,
  path: string,
  body?: unknown,
): Promise<{ status: number; json: T }> {
  const response = await app.handle(
    new Request(`http://localhost/api${path}`, {
      method,
      headers: { "content-type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    }),
  );
  return { status: response.status, json: (await response.json()) as T };
}

async function leadsOf(query: string): Promise<number[]> {
  const rows = (await call<Row[]>("GET", `/leads?${query}`)).json;
  return rows.map((r) => r.id);
}

const START = {
  class: "XSS",
  profile: "paragone-xss-tester",
  model: "m",
  tools: ["terminal", "skills"],
  max_iterations: 20,
  run_budget_seconds: 600,
  context_chars: 4200,
};

let leadId: number;
let otherLeadId: number;
let campaignId: number;

beforeAll(async () => {
  await seedCorpus(corpus);
  leadId = (await leadsOf("verdicts=SOURCE_REACHED"))[0]!;
  otherLeadId = (await leadsOf("verdicts=INCOMPLETE"))[0]!;
  campaignId = (
    await call<{ id: number }>("POST", "/campaigns", {
      filter: { verdicts: ["SOURCE_REACHED", "MIXED"] },
      origin: "cli",
    })
  ).json.id;
});

function open() {
  return call<{ id: number }>("POST", "/runs", {
    ...START,
    campaign_id: campaignId,
    lead_id: leadId,
  });
}

describe("filtres de la file", () => {
  it("`verdicts` garde les leads d'un des verdicts demandés", async () => {
    expect(await leadsOf("verdicts=SOURCE_REACHED,MIXED")).toEqual([leadId]);
    expect(await leadsOf("verdicts=INCOMPLETE")).toEqual([otherLeadId]);
    expect(
      (await leadsOf("verdicts=SOURCE_REACHED,INCOMPLETE")).sort(),
    ).toEqual([leadId, otherLeadId].sort());
  });

  it("refuse un verdict inconnu dans la liste", async () => {
    expect(
      (await call("GET", "/leads?verdicts=SOURCE_REACHED,NOPE")).status,
    ).toBe(422);
  });
});

describe("cycle de vie d'un run", () => {
  it("s'ouvre `running`, se clôt `done` avec verdict et motif, puis ne change plus", async () => {
    const opened = await open();
    expect(opened.status).toBe(200);
    const id = opened.json.id;

    const closed = await call<RunJson>("PATCH", `/runs/${id}`, {
      status: "done",
      verdict: "DISMISSED",
      reason: "Le sink est atteint mais l'entrée est encodée.",
      iterations: 7,
      duration_ms: 42000,
    });
    expect(closed.status).toBe(200);
    expect(closed.json).toMatchObject({
      status: "done",
      verdict: "DISMISSED",
      tools: ["terminal", "skills"],
      iterations: 7,
    });
    expect(closed.json.finished_at).toBeGreaterThan(0);

    const again = await call("PATCH", `/runs/${id}`, {
      status: "done",
      verdict: "CONFIRMED",
      reason: "autre",
    });
    expect(again.status).toBe(409);
    expect(
      (await call<RunJson[]>("GET", `/lead/${leadId}/runs`)).json.find(
        (r) => r.id === id,
      )?.verdict,
    ).toBe("DISMISSED");
  });

  it("un lead à verdict live sort de la file `untested`, un run en erreur l'y laisse", async () => {
    const both = "verdicts=SOURCE_REACHED,INCOMPLETE&untested=1";
    expect(await leadsOf(both)).toEqual([otherLeadId]);

    const errored = (
      await call<{ id: number }>("POST", "/runs", {
        ...START,
        campaign_id: campaignId,
        lead_id: otherLeadId,
      })
    ).json.id;
    await call("PATCH", `/runs/${errored}`, {
      status: "error",
      reason: "sortie invalide",
    });
    expect(await leadsOf(both)).toEqual([otherLeadId]);
  });

  it("refuse une clôture incohérente sans toucher au run", async () => {
    const id = (await open()).json.id;
    for (const body of [
      { status: "done", reason: "pas de verdict" },
      { status: "done", verdict: "CONFIRMED", reason: "  " },
      { status: "budget", verdict: "CONFIRMED" },
    ])
      expect((await call("PATCH", `/runs/${id}`, body)).status).toBe(422);
    expect(
      (
        await call("PATCH", `/runs/${id}`, {
          status: "done",
          verdict: "VULN",
          reason: "x",
        })
      ).status,
    ).toBe(422);
    expect(
      (await call("PATCH", `/runs/${id}`, { status: "running" })).status,
    ).toBe(422);
    const ok = await call<RunJson>("PATCH", `/runs/${id}`, {
      status: "budget",
    });
    expect(ok.status).toBe(200);
    expect(ok.json.verdict).toBeNull();
  });

  it("nomme la référence inconnue", async () => {
    expect(
      (
        await call<Failure>("POST", "/runs", {
          ...START,
          campaign_id: 9999,
          lead_id: leadId,
        })
      ).json.error,
    ).toMatch(/campagne/);
    expect(
      (
        await call<Failure>("POST", "/runs", {
          ...START,
          campaign_id: campaignId,
          lead_id: 9999,
        })
      ).json.error,
    ).toMatch(/lead/);
    expect(
      (await call("PATCH", "/runs/9999", { status: "error" })).status,
    ).toBe(404);
  });

  it("la campagne rend ses runs", async () => {
    const campaign = (
      await call<{ origin: string; filter: unknown; runs: RunJson[] }>(
        "GET",
        `/campaigns/${campaignId}`,
      )
    ).json;
    expect(campaign.origin).toBe("cli");
    expect(campaign.filter).toEqual({ verdicts: ["SOURCE_REACHED", "MIXED"] });
    expect(campaign.runs.length).toBeGreaterThanOrEqual(3);
    expect((await call("GET", "/campaigns/9999")).status).toBe(404);
  });
});

describe("GET /rules", () => {
  it("rend les règles du projet servi", async () => {
    const response = await call<{ scope: { in_scope: { asset: string }[] } }>(
      "GET",
      "/rules",
    );
    expect(response.status).toBe(200);
    expect(response.json.scope.in_scope[0]?.asset).toBe("https://a.test");
  });
});
