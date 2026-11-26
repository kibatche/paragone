/**
 * @author [A likely boring stuff made by] kbtch_ + Shevek
 * @desc scan.ts : Écritures du scan dans findings.db : fichiers, matches et leads, dans une transaction par
 *       fichier, et la lecture de l'empreinte qui rend le scan incrémental.
 */

import { Database, type SQLQueryBindings } from "bun:sqlite";
import {
  DEDUP_KEY_VERSION,
  isLeadClass,
  leadKind,
  type Lead,
} from "../analyze/constants/lead";
import type { AnalyzerMatch } from "../analyze/constants/types";
import { dedupKey } from "../analyze/taint/taint_report";
import { FILE_LABEL } from "./constants";
import { compressContent } from "./content";
import { getDatabase, readCount, withContext } from "./db";
import type {
  FileFilters,
  FileIdentity,
  FileState,
  FileRow,
  FileScan,
  MatchFilters,
  MatchRow,
} from "./types";

/** Id du fichier désigné par `identity`, `url` d'abord, puis `file_path`. */
function findFileId(
  database: Database,
  identity: FileIdentity,
): number | undefined {
  const { url, filePath } = identity;
  const byColumn = (column: "url" | "file_path", value: string | null) =>
    value === null
      ? undefined
      : database
          .query<{ id: number }, [string]>(
            `SELECT id FROM files WHERE ${column} = ?`,
          )
          .get(value)?.id;
  return byColumn("url", url) ?? byColumn("file_path", filePath);
}

/** @brief Ce que la base sait du fichier, ou undefined s'il n'a jamais été scanné. */
export function getFileState(identity: FileIdentity): FileState | undefined {
  const database = getDatabase();
  const id = findFileId(database, identity);
  if (id === undefined) return undefined;
  const row = database
    .query<{ sha256: string; hasContent: number }, [number]>(
      `SELECT sha256, EXISTS (SELECT 1 FROM file_contents WHERE file_id = files.id) hasContent
       FROM files WHERE id = ?`,
    )
    .get(id);
  return row
    ? { sha256: row.sha256, hasContent: row.hasContent === 1 }
    : undefined;
}

/** @brief Nombre de lignes d'une des tables du modèle. */
export function countRows(
  table: "files" | "matches" | "leads" | "judgements",
): number {
  return readCount(getDatabase(), `SELECT count(*) AS count FROM ${table}`);
}

/**
 * @brief Supprime la ligne `file_path` d'un fichier que `url` retrouve sur une autre ligne : un même
 *        fichier connu sous deux identités n'en fait qu'un. La cascade emporte ses matches.
 */
function dropDuplicateIdentity(
  database: Database,
  keptId: number,
  filePath: string | null,
): void {
  if (filePath === null) return;
  database
    .query<null, [string, number]>(
      "DELETE FROM files WHERE file_path = ? AND id != ?",
    )
    .run(filePath, keptId);
}

/**
 * @brief Id du fichier, inséré ou mis à jour. Une valeur déjà connue de `url`, `hostname`,
 *        `file_path` et `referrer` est conservée : l'autre outil ne fait que les compléter. Le
 *        `sha256`, la `source` et le contenu sont ceux du dernier import ; si le `sha256` change, les
 *        matches de l'ancienne version sont supprimés avec leurs leads, jugements et runs.
 */
function writeFile(database: Database, scan: FileScan): number {
  const existing = findFileId(database, scan);
  if (existing !== undefined)
    dropDuplicateIdentity(database, existing, scan.filePath);
  const values = [
    scan.url,
    scan.hostname,
    scan.filePath,
    scan.referrer,
    scan.timestamp,
    scan.source,
    scan.sha256,
    scan.status,
    scan.error ?? null,
    Date.now(),
  ];
  if (existing === undefined) {
    const row = database
      .query<{ id: number }, SQLQueryBindings[]>(
        `INSERT INTO files (url, hostname, file_path, referrer, timestamp, source, sha256, status,
           error, scanned_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING id`,
      )
      .get(...values);
    if (!row)
      throw new Error(`Error [writeFile]: aucun id pour ${fileLabel(scan)}`);
    return row.id;
  }
  const previous = database
    .query<{ sha256: string }, [number]>(
      "SELECT sha256 FROM files WHERE id = ?",
    )
    .get(existing);
  if (previous?.sha256 !== scan.sha256) {
    database
      .query<null, [number]>("DELETE FROM matches WHERE file_id = ?")
      .run(existing);
  }
  database
    .query<null, SQLQueryBindings[]>(
      `UPDATE files SET url = coalesce(url, ?), hostname = coalesce(hostname, ?),
         file_path = coalesce(file_path, ?), referrer = coalesce(referrer, ?),
         timestamp = coalesce(?, timestamp), source = ?, sha256 = ?, status = ?, error = ?,
         scanned_at = ? WHERE id = ?`,
    )
    .run(...values, existing);
  return existing;
}

/** @brief Remplace le contenu stocké du fichier. */
function writeContent(database: Database, fileId: number, text: string): void {
  database
    .query<null, SQLQueryBindings[]>(
      `INSERT INTO file_contents (file_id, content) VALUES (?, ?)
       ON CONFLICT(file_id) DO UPDATE SET content = excluded.content`,
    )
    .run(fileId, compressContent(text));
}

/** @brief Nom d'un fichier dans les messages : son URL, sinon son chemin. */
function fileLabel(identity: FileIdentity): string {
  return identity.url ?? identity.filePath ?? "(fichier sans identité)";
}

/** @brief Id du match (inséré, ou déjà présent à la même position). */
function writeMatch(
  database: Database,
  fileId: number,
  match: AnalyzerMatch,
): number {
  database
    .query<null, SQLQueryBindings[]>(
      `INSERT INTO matches (file_id, analyzer, value, start_line, start_column, end_line, end_column)
       VALUES (?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(file_id, analyzer, start_line, start_column) DO NOTHING`,
    )
    .run(
      fileId,
      match.analyzerName,
      match.value,
      match.start.line,
      match.start.column,
      match.end.line,
      match.end.column,
    );
  const row = database
    .query<{ id: number }, SQLQueryBindings[]>(
      "SELECT id FROM matches WHERE file_id = ? AND analyzer = ? AND start_line = ? AND start_column = ?",
    )
    .get(fileId, match.analyzerName, match.start.line, match.start.column);
  if (!row) {
    throw new Error(
      `Error [writeMatch]: match introuvable après insertion, ligne ${match.start.line}`,
    );
  }
  return row.id;
}

/**
 * @brief Insère un lead. Un lead dont la clé de dédup existe déjà pointe `duplicate_of` vers le
 *        premier lead canonique de cette clé.
 * @return 1 si le lead a été inséré, 0 s'il existait déjà à cette place.
 * @throws Si le lead ne porte pas au moins une `LeadClass` valide.
 */
function writeLead(
  database: Database,
  matchId: number,
  ordinal: number,
  lead: Lead,
  carrierText: string,
): number {
  // Dernier point où la faute est encore imputable : `JSON.stringify` aplatit `undefined` et les
  // fonctions en `null` dans un tableau, et plus rien en aval ne peut dire quel analyzer l'a
  // produite. Arrêt déclaré — un lead sans classe valide est un bug d'analyzer, pas une donnée.
  if (lead.class.length === 0 || !lead.class.every(isLeadClass))
    throw new Error(
      `writeLead: classes invalides pour l'analyzer ${lead.analyzerName} ` +
        `(${JSON.stringify(lead.class)}) — attendu des LeadClass, non vides`,
    );
  const key = dedupKey(lead, carrierText);
  const canonical = database
    .query<{ id: number }, SQLQueryBindings[]>(
      `SELECT id FROM leads WHERE dedup_key = ? AND dedup_version = ?
       AND duplicate_of IS NULL ORDER BY id LIMIT 1`,
    )
    .get(key, DEDUP_KEY_VERSION);
  const result = database
    .query<null, SQLQueryBindings[]>(
      `INSERT INTO leads (match_id, ordinal, kind, classes, dedup_key, dedup_version, reconstructed,
         pattern, verdict, lead, duplicate_of)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(match_id, ordinal) DO NOTHING`,
    )
    .run(
      matchId,
      ordinal,
      leadKind(lead.class),
      JSON.stringify(lead.class),
      key,
      DEDUP_KEY_VERSION,
      lead.reconstructed,
      lead.taint?.sink?.pattern ?? null,
      lead.taint?.verdict ?? null,
      JSON.stringify(lead),
      canonical?.id ?? null,
    );
  return result.changes;
}

/** @brief Insère les leads d'un match ; renvoie le nombre de leads ajoutés. */
function writeLeads(
  database: Database,
  matchId: number,
  match: AnalyzerMatch,
): number {
  let added = 0;
  for (const [ordinal, lead] of (match.leads ?? []).entries()) {
    added += writeLead(database, matchId, ordinal, lead, match.value);
  }
  return added;
}

/**
 * @brief Écrit un fichier scanné, ses matches et leurs leads, dans une seule transaction.
 *        Idempotent : un match ou un lead déjà présent à la même place n'est pas réécrit.
 * @return Nombre de leads ajoutés.
 */
export function saveFileScan(scan: FileScan): number {
  const database = getDatabase();
  const writeAll = database.transaction((): number => {
    const fileId = writeFile(database, scan);
    if (scan.content !== null) writeContent(database, fileId, scan.content);
    let added = 0;
    for (const match of scan.matches) {
      const matchId = writeMatch(database, fileId, match);
      added += writeLeads(database, matchId, match);
    }
    return added;
  });
  return withContext("saveFileScan", fileLabel(scan), writeAll);
}

type Bindings = Record<string, string | number | null>;

/** @brief Borne une pagination : 200 par défaut, entre 1 et 1000. */
function pageOf(
  limit: number | undefined,
  offset: number | undefined,
): Bindings {
  return {
    $limit: Math.min(Math.max(limit ?? 200, 1), 1000),
    $offset: Math.max(offset ?? 0, 0),
  };
}

function whereClause(where: string[]): string {
  return where.length ? ` WHERE ${where.join(" AND ")}` : "";
}

function fileWhere(filters: FileFilters): { where: string[]; args: Bindings } {
  const where: string[] = [];
  const args: Bindings = {};
  if (filters.status) {
    where.push("f.status = $status");
    args.$status = filters.status;
  }
  if (filters.source) {
    where.push("f.source = $source");
    args.$source = filters.source;
  }
  if (filters.hostname) {
    where.push("f.hostname = $hostname");
    args.$hostname = filters.hostname.toLowerCase();
  }
  if (filters.url) {
    where.push("f.url LIKE $url");
    args.$url = `%${filters.url}%`;
  }
  if (filters.q) {
    where.push(`${FILE_LABEL} LIKE $q`);
    args.$q = `%${filters.q}%`;
  }
  return { where, args };
}

/** @brief Fichiers scannés, par chemin, avec le nombre de matches et de leads de chacun. */
export function listFiles(filters: FileFilters = {}): FileRow[] {
  return withContext("listFiles", undefined, () => {
    const { where, args } = fileWhere(filters);
    return getDatabase()
      .query<FileRow, SQLQueryBindings[]>(
        `SELECT f.id, ${FILE_LABEL} path, f.url, f.hostname, f.referrer, f.timestamp, f.source, f.sha256, f.status, f.error, f.scanned_at,
           (SELECT count(*) FROM matches m WHERE m.file_id = f.id) matches,
           (SELECT count(*) FROM leads l JOIN matches m ON m.id = l.match_id WHERE m.file_id = f.id) leads
         FROM files f${whereClause(where)} ORDER BY path LIMIT $limit OFFSET $offset`,
      )
      .all({ ...args, ...pageOf(filters.limit, filters.offset) });
  });
}

/** @brief Nombre de fichiers qui passent les filtres, sans pagination. */
export function countFiles(filters: FileFilters = {}): number {
  return withContext("countFiles", undefined, () => {
    const { where, args } = fileWhere(filters);
    return readCount(
      getDatabase(),
      `SELECT count(*) AS count FROM files f${whereClause(where)}`,
      args,
    );
  });
}

function matchWhere(filters: MatchFilters): {
  where: string[];
  args: Bindings;
} {
  const where: string[] = [];
  const args: Bindings = {};
  if (filters.fileId !== undefined) {
    where.push("m.file_id = $fileId");
    args.$fileId = filters.fileId;
  }
  if (filters.analyzer) {
    where.push("m.analyzer = $analyzer");
    args.$analyzer = filters.analyzer;
  }
  return { where, args };
}

/** @brief Matches d'analyzers, par fichier puis par position, avec le nombre de leads de chacun. */
export function listMatches(filters: MatchFilters = {}): MatchRow[] {
  return withContext("listMatches", undefined, () => {
    const { where, args } = matchWhere(filters);
    return getDatabase()
      .query<MatchRow, SQLQueryBindings[]>(
        `SELECT m.id, m.file_id, ${FILE_LABEL} file, m.analyzer, m.value, m.start_line, m.start_column,
           m.end_line, m.end_column,
           (SELECT count(*) FROM leads l WHERE l.match_id = m.id) leads
         FROM matches m JOIN files f ON f.id = m.file_id${whereClause(where)}
         ORDER BY file, m.start_line, m.start_column, m.id LIMIT $limit OFFSET $offset`,
      )
      .all({ ...args, ...pageOf(filters.limit, filters.offset) });
  });
}

/** @brief Nombre de matches qui passent les filtres, sans pagination. */
export function countMatches(filters: MatchFilters = {}): number {
  return withContext("countMatches", undefined, () => {
    const { where, args } = matchWhere(filters);
    return readCount(
      getDatabase(),
      `SELECT count(*) AS count FROM matches m${whereClause(where)}`,
      args,
    );
  });
}
