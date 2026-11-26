/**
 * @author [A likely boring stuff made by] Shevek
 * @desc asset.ts : la provenance du fichier d'un lead, telle que l'outil de collecte l'a donnée.
 */

import { getDatabase } from "./db";

export interface LeadAsset {
  url: string | null;
  hostname: string | null;
  file_path: string | null;
  referrer: string | null;
  timestamp: string | null;
  source: string;
}

/** @brief Provenance du fichier du lead, ou undefined si le lead n'existe pas. */
export function getLeadAsset(leadId: number): LeadAsset | undefined {
  return (
    getDatabase()
      .query<LeadAsset, [number]>(
        `SELECT f.url, f.hostname, f.file_path, f.referrer, f.timestamp, f.source
         FROM leads l JOIN matches m ON m.id = l.match_id JOIN files f ON f.id = m.file_id
         WHERE l.id = ?`,
      )
      .get(leadId) ?? undefined
  );
}
