/**
 * @author [A likely boring stuff made by] Shevek
 * @desc files.test.ts : identité d'un fichier (url ou chemin), complétion entre deux outils, remplacement
 *       d'une version modifiée, et contenu stocké.
 */
import { describe, expect, it } from "vitest";
import { assertIsolated, enterTempProject } from "./seed";

await enterTempProject();
const { saveFileScan, getFileState, listFiles } = await import("../scan");
const { getFileContent } = await import("../content");
const { getDatabase } = await import("../db");

const URL_A = "https://app.example.com/main.js";
const MATCH = {
  analyzerName: "inner-html",
  filePath: "",
  value: "el.innerHTML = x",
  start: { line: 1, column: 0, index: 0 },
  end: { line: 1, column: 16, index: 16 },
  leads: [],
};

function scan(over: Partial<Parameters<typeof saveFileScan>[0]> = {}) {
  return saveFileScan({
    url: null,
    filePath: null,
    hostname: null,
    referrer: null,
    timestamp: null,
    source: "katana",
    sha256: "aaa",
    status: "ok",
    content: "el.innerHTML = x;",
    matches: [],
    ...over,
  });
}

const row = () =>
  getDatabase()
    .query<Record<string, string | null>, []>(
      "SELECT url, hostname, file_path, referrer, timestamp, source FROM files",
    )
    .get();

describe("files : identité et complétion", () => {
  it("stocke le contenu et le restitue à l'identique", async () => {
    await assertIsolated();
    scan({ url: URL_A, hostname: "app.example.com", content: "é = 1;\n" });
    const id = listFiles()[0]!.id;
    expect(getFileContent(id)).toBe("é = 1;\n");
    expect(getFileState({ url: URL_A, filePath: null })).toEqual({
      sha256: "aaa",
      hasContent: true,
    });
  });

  it("complète une valeur nulle et garde une valeur présente", () => {
    scan({
      url: URL_A,
      filePath: "/x/main.js",
      source: "jxscout",
      referrer: "https://app.example.com/login",
      timestamp: "2026-09-27T11:05:27Z",
    });
    scan({ url: URL_A, referrer: "https://autre/", timestamp: null });
    expect(row()).toMatchObject({
      file_path: "/x/main.js",
      referrer: "https://app.example.com/login",
      timestamp: "2026-09-27T11:05:27Z",
      source: "katana",
    });
    expect(listFiles()).toHaveLength(1);
  });

  it("retrouve par chemin un fichier que l'URL ne désigne pas encore", () => {
    scan({ filePath: "/y/b.js", source: "dir" });
    scan({ filePath: "/y/b.js", url: "https://h/b.js", source: "jxscout" });
    const files = listFiles({ q: "/y/b.js" });
    expect(files).toHaveLength(1);
    expect(
      getFileState({ url: "https://h/b.js", filePath: null }),
    ).toBeDefined();
  });

  it("fusionne deux lignes quand un import les relie", () => {
    scan({ url: "https://h/c.js" });
    scan({ filePath: "/z/c.js", source: "dir" });
    scan({ url: "https://h/c.js", filePath: "/z/c.js", source: "jxscout" });
    expect(listFiles({ q: "c.js" })).toHaveLength(1);
  });

  it("supprime matches et leads d'une version dont le sha256 change", () => {
    const key = { url: "https://h/d.js" };
    scan({ ...key, matches: [{ ...MATCH, leads: [] }] });
    const count = () =>
      getDatabase()
        .query<{ n: number }, []>(
          "SELECT count(*) n FROM matches m JOIN files f ON f.id = m.file_id WHERE f.url = 'https://h/d.js'",
        )
        .get()!.n;
    expect(count()).toBe(1);
    scan({ ...key, sha256: "bbb", matches: [] });
    expect(count()).toBe(0);
  });

  it("garde les matches quand le sha256 est identique", () => {
    const key = { url: "https://h/e.js" };
    scan({ ...key, matches: [MATCH] });
    scan({ ...key, matches: [MATCH] });
    const n = getDatabase()
      .query<{ n: number }, []>(
        "SELECT count(*) n FROM matches m JOIN files f ON f.id = m.file_id WHERE f.url = 'https://h/e.js'",
      )
      .get()!.n;
    expect(n).toBe(1);
  });
});
