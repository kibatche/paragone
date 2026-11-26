/**
 * @desc Types liés aux sources de JS d'un scan.
 */

import type { FileSource } from "../../db/constants";
import type { FileIdentity } from "../../db/types";

/** Un JS à scanner : ce que l'outil de collecte en sait, et de quoi lire son contenu. */
export interface SourceEntry extends FileIdentity {
  hostname: string | null;
  referrer: string | null;
  timestamp: string | null;
  source: FileSource;
  /** Contenu à analyser ; rejette si le fichier est illisible. */
  read: () => Promise<string>;
}
