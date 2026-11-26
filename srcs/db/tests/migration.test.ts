/**
 * @author [A likely boring stuff made by] Shevek
 * @desc migration.test.ts : une base à l'ancien schéma de `files` (colonne `path`) passe au schéma
 *       courant sans perdre ses fichiers ni les matches qui les référencent.
 */
import { Database } from "bun:sqlite";
import { describe, expect, it } from "vitest";
import { assertIsolated, enterTempProject } from "./seed";

const root = await enterTempProject();
const { config } = await import("../../config/config");

const legacy = new Database(config.paragone_db_file, { create: true });
legacy.run(`CREATE TABLE files (id INTEGER PRIMARY KEY, path TEXT NOT NULL UNIQUE,
  sha256 TEXT NOT NULL, status TEXT NOT NULL, error TEXT, scanned_at INTEGER NOT NULL) STRICT`);
legacy.run(`CREATE TABLE matches (id INTEGER PRIMARY KEY,
  file_id INTEGER NOT NULL REFERENCES files(id) ON DELETE CASCADE, analyzer TEXT NOT NULL,
  value TEXT NOT NULL, start_line INTEGER NOT NULL, start_column INTEGER NOT NULL,
  end_line INTEGER NOT NULL, end_column INTEGER NOT NULL,
  UNIQUE (file_id, analyzer, start_line, start_column)) STRICT`);
legacy.run("INSERT INTO files VALUES (7, '/old/a.js', 'abc', 'ok', NULL, 1)");
legacy.run("INSERT INTO matches VALUES (1, 7, 'x', 'v', 1, 0, 1, 1)");
legacy.close();

const { getDatabase } = await import("../db");

describe("migration de files", () => {
  it("garde les ids, reporte path dans file_path et conserve les matches", async () => {
    await assertIsolated();
    const database = getDatabase();
    expect(
      database
        .query("SELECT id, file_path, url, source, sha256 FROM files")
        .all(),
    ).toEqual([
      {
        id: 7,
        file_path: "/old/a.js",
        url: null,
        source: "dir",
        sha256: "abc",
      },
    ]);
    expect(database.query("SELECT file_id FROM matches").all()).toEqual([
      { file_id: 7 },
    ]);
    expect(database.query("PRAGMA foreign_key_check").all()).toEqual([]);
    expect(root).toBeTruthy();
  });
});
