/**
 * @author [A likely boring stuff made by] Shevek
 * @desc open.test.ts : /lead/:id/open écrit le contenu stocké du lead et l'ouvre, même pour un fichier
 *       katana sans chemin ; /source rend le même contenu.
 */
import { chmodSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { assertIsolated, enterTempProject } from "../../db/tests/seed";

const root = await enterTempProject();
const recorder = join(root, "editor.sh");
const record = join(root, "editor.args");
writeFileSync(recorder, `#!/bin/sh\necho "$@" > ${record}\n`);
chmodSync(recorder, 0o755);
process.env.paragone_EDITOR = recorder;

const { createApp } = await import("../app");
const { saveFileScan } = await import("../../db/scan");
const { analyzeSource, sourceOfName } = await import("../../analyze/analyzer");
await assertIsolated();
const app = await createApp({ port: 0, host: "127.0.0.1", cors: [] });

const URL_JS = "https://a.test/dir/main.js?v=1";
const TEXT = "var v = location.hash;\ndocument.body.innerHTML = v;\n";
saveFileScan({
  url: URL_JS,
  filePath: null,
  hostname: "a.test",
  referrer: null,
  timestamp: null,
  source: "katana",
  sha256: "ab".repeat(32),
  status: "ok",
  content: TEXT,
  matches: analyzeSource(sourceOfName(URL_JS, TEXT)),
});

async function call(method: string, path: string) {
  const response = await app.handle(
    new Request(`http://localhost/api${path}`, {
      method,
      headers: { "content-type": "application/json" },
    }),
  );
  return {
    status: response.status,
    json: (await response.json()) as Record<string, unknown>,
  };
}

describe("open", () => {
  it("ouvre le contenu stocké d'un fichier katana, à la ligne du match", async () => {
    const leads = (await call("GET", "/leads?limit=50")).json as unknown as {
      id: number;
    }[];
    const id = leads[0]!.id;
    const opened = await call("POST", `/lead/${id}/open`);
    expect(opened).toEqual({ status: 200, json: { ok: true } });
    const args = readFileSync(record, "utf8").trim();
    const [flag, target] = args.split(" ");
    expect(flag).toBe("--goto");
    const file = target!.replace(/:\d+:\d+$/, "");
    expect(file).toContain(
      join(root, ".paragone", "open", "abababababab-main.js"),
    );
    expect(readFileSync(file, "utf8")).toBe(TEXT);
    const byLead = (await call("GET", `/source?id=${id}`)).json;
    expect(byLead).toMatchObject({ file: URL_JS, text: TEXT, targetLine: 2 });
    const files = (await call("GET", "/files")).json as unknown as {
      id: number;
    }[];
    const byFile = (await call("GET", `/source?file=${files[0]!.id}`)).json;
    expect(byFile).toEqual({ file: URL_JS, text: TEXT });
  });

  it("refuse l'absence ou le cumul de id et file, et 404 pour un fichier inconnu", async () => {
    expect((await call("GET", "/source")).status).toBe(400);
    expect((await call("GET", "/source?id=1&file=1")).status).toBe(400);
    expect((await call("GET", "/source?file=999999")).status).toBe(404);
  });

  it("404 pour un lead inconnu", async () => {
    expect((await call("POST", "/lead/999999/open")).status).toBe(404);
  });
});
