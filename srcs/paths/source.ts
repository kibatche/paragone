/**
 * @author [A likely boring stuff made by] Shevek
 * @desc source.ts : Lecture du fichier source, par lead ou par fichier, dans la base : l'identifiant vient du client, jamais
 *       un chemin.
 */

import { getFileContent, getFileLabel, getLeadContent } from "../db/content";
import { getLeadLocation } from "../db/queue";

/** Le texte entier d'un fichier et la ligne visée dans ce fichier. */
export interface SourceFile {
  file: string;
  /** Absente quand le fichier est lu directement, sans lead. */
  targetLine?: number;
  text: string;
}

/**
 * @brief Texte entier du fichier d'un lead, avec la ligne de son match : celui que le scan a stocké,
 *        auquel les numéros de ligne se rapportent.
 * @return null si le lead n'existe pas.
 * @throws si le lead n'a pas de contenu en base, avec son fichier et son id.
 */
export function readLeadSource(id: number): SourceFile | null {
  const location = getLeadLocation(id);
  if (!location) return null;
  const text = getLeadContent(id);
  if (text === undefined) {
    throw new Error(
      `Error [readLeadSource]: ${location.file} sans contenu en base (lead ${id})`,
    );
  }
  return { file: location.file, targetLine: location.line, text };
}

/**
 * @brief Texte entier d'un fichier, tel que le scan l'a stocké.
 * @return null si le fichier n'existe pas.
 * @throws si le fichier n'a pas de contenu en base.
 */
export function readFileSource(fileId: number): SourceFile | null {
  const file = getFileLabel(fileId);
  if (file === null) return null;
  const text = getFileContent(fileId);
  if (text === undefined) {
    throw new Error(
      `Error [readFileSource]: ${file} sans contenu en base (fichier ${fileId})`,
    );
  }
  return { file, text };
}
