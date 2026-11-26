/**
 * @author [A likely boring stuff made by] Shevek
 * @desc jxscout.ts : source `--analyze-jxscout`, les assets JS d'une base jxscout. Le contenu est le
 *       fichier à `fs_path`, beautifié à nouveau : la mise en forme est la même pour les trois sources.
 */

import { Database } from "bun:sqlite";
import { beautify } from "../beautify";
import { hostnameOf } from "./katana";
import type { SourceEntry } from "./types";

interface AssetRow {
  url: string;
  fs_path: string;
  updated_at: string | number | null;
  request_headers: string | null;
}

/** @brief Le Referer de la requête ; `request_headers` est un objet JSON, dont seul cet en-tête est lu (le reste porte les cookies). */
function refererOf(requestHeaders: string | null): string | null {
  if (requestHeaders === null) return null;
  try {
    const headers: unknown = JSON.parse(requestHeaders);
    if (typeof headers !== "object" || headers === null) return null;
    const entry = Object.entries(headers).find(
      ([name]) => name.toLowerCase() === "referer",
    );
    return typeof entry?.[1] === "string" ? entry[1] : null;
  } catch {
    return null;
  }
}

/** @brief Les assets JS non inline de la base, dans l'ordre des URL. */
export function jxscoutEntries(dbPath: string): SourceEntry[] {
  const database = new Database(dbPath, { readonly: true });
  try {
    const rows = database
      .query<AssetRow, []>(
        `SELECT url, fs_path, updated_at, request_headers FROM assets
         WHERE content_type = 'JS' AND is_inline_js = 0 ORDER BY url`,
      )
      .all();
    return rows.map((row) => ({
      url: row.url,
      filePath: row.fs_path,
      hostname: hostnameOf(row.url),
      referrer: refererOf(row.request_headers),
      timestamp: row.updated_at === null ? null : String(row.updated_at),
      source: "jxscout",
      read: async () => beautify(await Bun.file(row.fs_path).text()),
    }));
  } finally {
    database.close();
  }
}
