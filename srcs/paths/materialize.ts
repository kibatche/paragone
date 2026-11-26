/**
 * @author [A likely boring stuff made by] Shevek
 * @desc materialize.ts : Écrit sur le disque le contenu stocké d'un lead, pour l'ouvrir dans un éditeur.
 *       Le fichier d'origine n'est jamais lu : les numéros de ligne se rapportent au contenu en base.
 */

import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { config } from "../config/config";
import { getLeadContent } from "../db/content";
import { getLead } from "../db/queue";

/** Dossier des fichiers écrits pour l'éditeur, dans le dossier de paragone. */
function openDirectory(): string {
  return join(config.paragone_directory, "open");
}

/** @brief Nom de fichier sûr : dernier segment de l'URL ou du chemin, sans caractère de chemin. */
function safeName(label: string): string {
  const last = label.split(/[?#]/)[0]!.split("/").pop() ?? "";
  return last.replace(/[^\w.-]/g, "_") || "source.js";
}

/**
 * @brief Écrit le contenu stocké du fichier du lead et rend son chemin avec la position du match.
 *        Le nom porte le sha256 : un même contenu donne le même fichier.
 * @return null si le lead n'existe pas.
 * @throws si le lead n'a pas de contenu en base.
 */
export function materializeLeadSource(
  id: number,
): { path: string; line: number; column: number } | null {
  const lead = getLead(id);
  if (!lead) return null;
  const text = getLeadContent(id);
  if (text === undefined) {
    throw new Error(
      `Error [materializeLeadSource]: ${lead.file} sans contenu en base (lead ${id})`,
    );
  }
  mkdirSync(openDirectory(), { recursive: true });
  const path = join(
    openDirectory(),
    `${lead.sha256.slice(0, 12)}-${safeName(lead.file)}`,
  );
  writeFileSync(path, text);
  return { path, line: lead.line, column: lead.column };
}
