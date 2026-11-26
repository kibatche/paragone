/**
 * @author [A likely boring stuff made by] Shevek
 * @desc sources.test.ts : lecture d'un JSONL katana et d'une base jxscout, puis scan des deux sur une
 *       même URL : un seul fichier, métadonnées complétées, contenu du dernier import.
 */
import { Database } from "bun:sqlite";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { assertIsolated, enterTempProject } from "../../db/tests/seed";

const root = await enterTempProject();
const { setConfig } = await import("../../config/config");
const { ensureScan } = await import("../scan");
const { getDatabase } = await import("../../db/db");
const { getFileContent } = await import("../../db/content");

const URL_JS = "https://app.example.com/main.js";
const BODY = "var x=location.hash;document.body.innerHTML=x;";

function katanaLine(endpoint: string, contentType: string, body: string) {
  return JSON.stringify({
    timestamp: "2026-11-22T22:41:53.322282326+01:00",
    request: {
      method: "GET",
      endpoint,
      tag: "script",
      attribute: "src",
      source: "https://app.example.com",
      raw: "GET /main.js HTTP/1.1\r\nHost: app.example.com\r\n\r\n",
    },
    response: {
      status_code: 200,
      headers: { "Content-Type": contentType },
      body,
    },
  });
}

const katana = join(root, "katana.jsonl");
writeFileSync(
  katana,
  [
    katanaLine(URL_JS, "text/javascript; charset=utf-8", BODY),
    katanaLine("https://app.example.com/page", "text/html", "<html></html>"),
    katanaLine("https://app.example.com/s.js", "application/json", "{}"),
  ].join("\n") + "\n",
);

const assets = join(root, "jxscout");
mkdirSync(assets);
writeFileSync(
  join(assets, "main.js"),
  "var y = location.hash;\ndocument.body.innerHTML = y;\n",
);
const jxscoutDb = join(root, "db.sql");
const jx = new Database(jxscoutDb, { create: true });
jx.run(`CREATE TABLE assets (id INTEGER PRIMARY KEY, url TEXT, content_type TEXT, fs_path TEXT,
  is_inline_js INTEGER, updated_at TEXT, request_headers TEXT)`);
const insert = jx.query("INSERT INTO assets VALUES (NULL, ?, ?, ?, ?, ?, ?)");
insert.run(
  URL_JS,
  "JS",
  join(assets, "main.js"),
  0,
  "2026-11-23T10:00:00Z",
  JSON.stringify({ Cookie: "s=1", Referer: "https://app.example.com/login" }),
);
insert.run(
  "https://app.example.com/inline.js",
  "JS",
  join(assets, "x.js"),
  1,
  "t",
  null,
);
insert.run(
  "https://app.example.com/gone.js",
  "JS",
  join(assets, "gone.js"),
  0,
  "t",
  null,
);
insert.run(
  "https://app.example.com/index",
  "HTML",
  join(assets, "i.html"),
  0,
  "t",
  null,
);
jx.close();

const none = { analyzeDir: [], analyzeJxscout: [], analyzeKatana: [] };
const files = () =>
  getDatabase()
    .query<Record<string, string | null>, []>(
      "SELECT url, hostname, file_path, referrer, timestamp, source, status FROM files ORDER BY url",
    )
    .all();

describe("sources katana et jxscout", () => {
  it("katana : ne retient que les réponses JavaScript", async () => {
    await assertIsolated();
    setConfig({ ...none, analyzeKatana: [katana], classes: ["xss"], batch: 1 });
    const summary = await ensureScan();
    expect(summary).toMatchObject({ files: 1, scanned: 1 });
    expect(files()).toEqual([
      {
        url: URL_JS,
        hostname: "app.example.com",
        file_path: null,
        referrer: "https://app.example.com",
        timestamp: "2026-11-22T22:41:53.322282326+01:00",
        source: "katana",
        status: "ok",
      },
    ]);
    const id = getDatabase()
      .query<{ id: number }, []>("SELECT id FROM files")
      .get()!.id;
    expect(getFileContent(id)).toContain("document.body.innerHTML = x;");
  });

  it("jxscout : un fichier absent du disque est un read_error explicite", async () => {
    setConfig({
      ...none,
      analyzeJxscout: [jxscoutDb],
      classes: ["xss"],
      batch: 1,
    });
    const summary = await ensureScan();
    expect(summary).toMatchObject({ files: 2, readErrors: 1 });
    const gone = files().find((f) => f.url?.endsWith("gone.js"));
    expect(gone).toMatchObject({ status: "read_error", source: "jxscout" });
  });

  it("une même URL vue par les deux outils reste un fichier, complété, au contenu du dernier import", () => {
    const main = files().filter((f) => f.url === URL_JS);
    expect(main).toEqual([
      {
        url: URL_JS,
        hostname: "app.example.com",
        file_path: join(assets, "main.js"),
        referrer: "https://app.example.com",
        timestamp: "2026-11-23T10:00:00Z",
        source: "jxscout",
        status: "ok",
      },
    ]);
  });
});

describe("jxscout : Referer", () => {
  it("est lu dans l'objet JSON request_headers, sans autre en-tête", async () => {
    const { jxscoutEntries } = await import("../sources/jxscout");
    const entries = jxscoutEntries(jxscoutDb);
    expect(entries.find((e) => e.url === URL_JS)?.referrer).toBe(
      "https://app.example.com/login",
    );
    expect(
      entries.find((e) => e.url?.endsWith("gone.js"))?.referrer,
    ).toBeNull();
  });
});

describe("katana : lecture en flux", () => {
  it("relit le bon corps par position, octets multi-octets, doublons et dernière ligne sans saut compris", async () => {
    const { katanaEntries } = await import("../sources/katana");
    const path = join(root, "stream.jsonl");
    const js = (marker: string) => `var m = "é€😀${marker}";\n`;
    writeFileSync(
      path,
      [
        katanaLine("https://a.test/1.js", "text/javascript", js("un")),
        "",
        katanaLine("https://a.test/2.js", "text/javascript", js("vieux")),
        katanaLine(
          "https://a.test/3.js",
          "application/javascript",
          js("trois"),
        ),
        katanaLine("https://a.test/2.js", "text/javascript", js("récent")),
      ].join("\n"),
    );
    const entries = await katanaEntries(path);
    const byUrl = Object.fromEntries(
      await Promise.all(entries.map(async (e) => [e.url, await e.read()])),
    );
    expect(byUrl["https://a.test/1.js"]).toContain("é€😀un");
    expect(byUrl["https://a.test/2.js"]).toContain("é€😀récent");
    expect(byUrl["https://a.test/3.js"]).toContain("é€😀trois");
    expect(entries).toHaveLength(3);
  });

  it("nomme le fichier et la ligne d'une ligne invalide", async () => {
    const { katanaEntries } = await import("../sources/katana");
    const path = join(root, "bad.jsonl");
    writeFileSync(
      path,
      katanaLine("https://a.test/1.js", "text/javascript", "x") + '\n{"a":1}\n',
    );
    await expect(katanaEntries(path)).rejects.toThrow("bad.jsonl:2");
  });
});
