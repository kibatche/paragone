/**
 * @author [A likely boring stuff made by] Shevek
 * @desc beautify.ts : point d'entrée unique de la mise en forme du code à analyser. Toutes les sources
 *       (dossier, jxscout, katana) y passent : les numéros de ligne d'un lead sont ceux du code mis en forme.
 *       Le JavaScript est réécrit par Babel (mise en page d'origine effacée, commentaires conservés)
 *       puis formaté par Prettier : un même code donne le même texte, quel que soit l'outil qui l'a collecté.
 */

import generate from "@babel/generator";
import { parse } from "@babel/parser";
import { format } from "prettier";

/** Parseur de Prettier ; `typescript` pour `.ts` et `.tsx`, `babel` sinon. */
export type BeautifyParser = "babel" | "typescript";

/** @brief Parseur qui convient à ce nom de fichier ou chemin. */
export function parserFor(name: string): BeautifyParser {
  return /\.tsx?$/i.test(name) ? "typescript" : "babel";
}

/** @brief Le code sur une ligne, sans mise en page d'origine, commentaires conservés. */
function flatten(code: string): string {
  const ast = parse(code, { sourceType: "unambiguous" });
  return generate(ast, { minified: true, comments: true }).code;
}

/**
 * @brief Le code mis en forme.
 * @return JavaScript : Babel puis Prettier, ou Prettier seul si Babel échoue. TypeScript : Prettier seul.
 *         Le code tel quel s'il ne se laisse pas parser : le scan le dira.
 */
export async function beautify(
  code: string,
  parser: BeautifyParser = "babel",
): Promise<string> {
  try {
    const input = parser === "babel" ? tryFlatten(code) : code;
    return await format(input, { parser });
  } catch {
    return code;
  }
}

/** @brief `flatten`, ou le code d'origine quand Babel ne le lit pas. */
function tryFlatten(code: string): string {
  try {
    return flatten(code);
  } catch {
    return code;
  }
}
