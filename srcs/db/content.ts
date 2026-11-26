/**
 * @author [A likely boring stuff made by] kbtch_ + Shevek
 * @desc content.ts : le JS de chaque fichier, entier, compressé en zstd dans `file_contents`.
 */

import { FILE_LABEL } from "./constants";
import { getDatabase } from "./db";

const ZSTD_LEVEL = 9;

/** @brief Le texte en zstd, tel qu'il est stocké. */
export function compressContent(text: string): Uint8Array {
  return Bun.zstdCompressSync(text, { level: ZSTD_LEVEL });
}

/** @brief Le texte d'un contenu stocké. */
export function decompressContent(stored: Uint8Array): string {
  return new TextDecoder().decode(Bun.zstdDecompressSync(stored));
}

const LEAD_CONTENT_SQL = `SELECT c.content FROM leads l JOIN matches m ON m.id = l.match_id
     JOIN file_contents c ON c.file_id = m.file_id WHERE l.id = ?`;

function readContent(sql: string, id: number): string | undefined {
  const row = getDatabase()
    .query<{ content: Uint8Array }, [number]>(sql)
    .get(id);
  return row === null ? undefined : decompressContent(row.content);
}

/** @brief Contenu du fichier, ou undefined s'il n'en a pas en base. */
export function getFileContent(fileId: number): string | undefined {
  return readContent(
    "SELECT content FROM file_contents WHERE file_id = ?",
    fileId,
  );
}

/** @brief Nom d'un fichier (chemin, sinon URL), ou null s'il n'existe pas. */
export function getFileLabel(fileId: number): string | null {
  const row = getDatabase()
    .query<{ label: string }, [number]>(
      `SELECT ${FILE_LABEL} label FROM files f WHERE f.id = ?`,
    )
    .get(fileId);
  return row?.label ?? null;
}

/** @brief Contenu du fichier d'un lead, ou undefined si le lead ou son contenu n'existe pas. */
export function getLeadContent(leadId: number): string | undefined {
  return readContent(LEAD_CONTENT_SQL, leadId);
}

/** @brief Contenu du fichier d'un lead tel que stocké (zstd), sans le décompresser. */
export function getLeadContentCompressed(
  leadId: number,
): Uint8Array | undefined {
  return (
    getDatabase()
      .query<{ content: Uint8Array }, [number]>(LEAD_CONTENT_SQL)
      .get(leadId)?.content ?? undefined
  );
}
