/**
 * @author [A likely boring stuff made by] Shevek
 * @desc error_message.ts : le texte d'une erreur attrapée, dont le type est `unknown`.
 */

/** @brief Le message de `error` s'il est une `Error`, sinon sa conversion en texte. */
export function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
