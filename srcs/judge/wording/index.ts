/**
 * @author [A likely boring stuff made by] Shevek
 * @desc wording/index.ts : Point d'entrée des textes du juge, rédigés en anglais.
 */

import { CASE } from "./case";
import { CODE_EXEC } from "./code_exec";
import { CSPT } from "./cspt";
import { OPEN_REDIRECT } from "./open_redirect";
import type { Wording } from "./types";
import { WEB_MESSAGE } from "./web_message";
import { XSS } from "./xss";

/** Tous les textes du juge. */
export const WORDING: Wording = {
  case: CASE,
  CSPT,
  XSS,
  CODE_EXEC,
  OPEN_REDIRECT,
  WEB_MESSAGE,
};
