/**
 * @author [A likely boring stuff made by] kbtch_ + Shevek
 * @desc dir.ts : source `--analyze-dir`, les .js et .ts d'un dossier ou un fichier seul, beautifiés.
 */

import { statSync } from "node:fs";
import { glob } from "node:fs/promises";
import { isFile } from "../../path_utils/path_utils";
import { beautify, parserFor } from "../beautify";
import type { SourceEntry } from "./types";

/** Ce qu'une analyse n'a aucun intérêt à lire : dépendances, bibliothèques, scripts inline de jxscout. */
const EXCLUDED = [
  "**/node_modules/*",
  "**/*vendor*",
  "**/third_party/",
  "**/bower_components/*",
  "**/dist/*",
  "**/*.inline.*",
];

/**
 * @brief `target` s'il est un fichier, sinon les .js et .ts qu'il contient, triés.
 * @throws si `target` n'existe pas.
 */
async function scriptPaths(target: string): Promise<string[]> {
  if (statSync(target).isFile()) return [target];
  const paths: string[] = [];
  for await (const path of glob([`${target}/**/*.ts`, `${target}/**/*.js`], {
    exclude: EXCLUDED.map((pattern) => `${target}/${pattern}`),
  })) {
    if (isFile(path)) paths.push(path);
  }
  return paths.sort();
}

/** @brief Les fichiers de `target`, dans l'ordre des chemins. */
export async function dirEntries(target: string): Promise<SourceEntry[]> {
  const paths = await scriptPaths(target);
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
