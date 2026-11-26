/**
 * @author [A likely boring stuff made by] Shevek
 * @desc dir.ts : source `--analyze-dir`, les .js et .ts d'un dossier ou un fichier seul, beautifiés.
 */

import { beautify, parserFor } from "../beautify";
import { cleanUnwantedPath } from "../../paths/clean_unwanted_paths";
import type { SourceEntry } from "./types";

/** @brief Les fichiers de `target`, dans l'ordre des chemins. */
export async function dirEntries(target: string): Promise<SourceEntry[]> {
  const paths = [...(await cleanUnwantedPath(target))].sort();
  return paths.map((path) => ({
    url: null,
    filePath: path,
    hostname: null,
    referrer: null,
    timestamp: null,
    source: "dir",
    read: async () => beautify(await Bun.file(path).text(), parserFor(path)),
  }));
}
