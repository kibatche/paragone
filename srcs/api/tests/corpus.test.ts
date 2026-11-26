/**
 * @author [A likely boring stuff made by] Shevek
 * @desc corpus.test.ts : /files expose la provenance et la filtre par source, hostname et URL ; la fiche
 *       d'un lead porte son asset.
 */
import { describe, expect, it } from "vitest";
import { assertIsolated, enterTempProject } from "../../db/tests/seed";

await enterTempProject();
const { createApp } = await import("../app");
const { saveFileScan } = await import("../../db/scan");
const { analyzeSource, sourceOfName } = await import("../../analyze/analyzer");
await assertIsolated();
const app = await createApp({ port: 0, host: "127.0.0.1", cors: [] });

function add(url: string, hostname: string, source: "katana" | "jxscout") {
  const text = `var v = location.hash;\ndocument.body.innerHTML = v; // ${hostname}\n`;
  saveFileScan({
    url,
    filePath: null,
    hostname,
    referrer: "https://ref.test/",
    timestamp: "t",
    source,
    sha256: url,
    status: "ok",
    content: text,
    matches: analyzeSource(sourceOfName(url, text)),
  });
}
add("https://a.test/x/main.js", "a.test", "katana");
add("https://b.test/y/app.js", "b.test", "jxscout");

async function get<T>(path: string): Promise<{ status: number; json: T }> {
  const response = await app.handle(new Request(`http://localhost/api${path}`));
  return { status: response.status, json: (await response.json()) as T };
}
type FileJson = {
  url: string;
  hostname: string;
  source: string;
  referrer: string;
};

describe("corpus : provenance", () => {
  it("expose url, hostname, source, timestamp et referrer", async () => {
    const { json } = await get<FileJson[]>("/files");
    expect(json.map((f) => f.url)).toEqual([
      "https://a.test/x/main.js",
      "https://b.test/y/app.js",
    ]);
    expect(json[0]).toMatchObject({
      hostname: "a.test",
      source: "katana",
      timestamp: "t",
      referrer: "https://ref.test/",
    });
  });

  it.each([
    ["source=jxscout", ["b.test"]],
    ["hostname=a.test", ["a.test"]],
    ["hostname=A.TEST", ["a.test"]],
    ["url=/y/", ["b.test"]],
    ["source=katana&hostname=b.test", []],
  ])("filtre %s", async (query, hosts) => {
    const list = (await get<FileJson[]>(`/files?${query}`)).json;
    const count = (await get<{ total: number }>(`/files/count?${query}`)).json
      .total;
    expect(list.map((f) => f.hostname)).toEqual(hosts);
    expect(count).toBe(hosts.length);
  });

  it("la fiche d'un lead porte son asset", async () => {
    const leads = (await get<{ id: number }[]>("/leads?limit=50")).json;
    const { json } = await get<{
      asset: { hostname: string; source: string; file_path: null };
    }>(`/lead/${leads[0]!.id}`);
    expect(json.asset).toMatchObject({
      hostname: expect.any(String),
      file_path: null,
    });
  });
});
