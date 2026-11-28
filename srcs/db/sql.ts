/**
 * @author [A likely boring stuff made by] Shevek
 * @desc sql.ts : fragments SQL partagés par les lectures de `scan.ts` et de `queue.ts`.
 */

/** @brief La clause ` WHERE a AND b` des conditions `where`, ou le texte vide sans condition. */
export function whereClause(where: string[]): string {
  return where.length ? ` WHERE ${where.join(" AND ")}` : "";
}
