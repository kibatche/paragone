/**
 * @author [A likely boring stuff made by] Shevek
 * @desc web_message.ts : Rubric et lignes de dossier de la classe WEB_MESSAGE, en anglais.
 */

import { POSTMESSAGE_ANALYZER_NAME } from "../../analyze/ast_analyzers/web_message/postmessage";
import { ONMESSAGE_ANALYZER_NAME } from "../../analyze/ast_analyzers/web_message/onmessage";
import { ADD_EVENT_LISTENER_ANALYZER_NAME } from "../../analyze/ast_analyzers/web_message/add_event_listener";
import { ONHASHCHANGE_ANALYZER_NAME } from "../../analyze/ast_analyzers/web_message/onhashchange";
import type { ClassWording, WebMessageLines } from "./types";

export const WEB_MESSAGE: ClassWording<WebMessageLines> = {
  rubric: {
    definition: [
      "You are a triage judge for the WEB_MESSAGE class (messages between windows).",
      "Two situations, which the [Role] line of the dossier tells apart. Emission: postMessage sends data to another window; with the target origin `*` or a variable, any page that holds the receiving window (iframe, popup) receives the message: a leak if the data is sensitive (token, credentials, personal data). Reception: a handler (onmessage, addEventListener('message'), onhashchange) processes data coming from outside; without a strict check of event.origin, any site can send it data, which becomes an attacker source.",
      "What matters: for emission, the sensitivity of the data and the target origin; for reception, the origin check (strict equality: safe; indexOf, includes, startsWith, endsWith, an unanchored regex: bypassable) and what the handler does with the data (HTML sink, navigation, request, eval).",
      "Three states not to be confused: unarmed (a real exchange, with no sensitive data and no sink identified), unproven (target origin, origin check or data coming from a variable whose value cannot be shown statically), false positive (fixed origin, strict check, constant data, third-party code). Only the false positive is rejected.",
    ].join("\n\n"),
    scoreQuestion: "What is the triage verdict of this WEB_MESSAGE lead?",
    scores: {
      HIGH: "Emission of sensitive data to an origin `*` or not fixed; or reception with no origin check (or a bypassable one) whose data reaches a sink (HTML, navigation, request, eval).",
      MEDIUM:
        "Emission to a non-fixed origin of data whose sensitivity is uncertain; or reception with no origin check, with no visible sink reached.",
      IN_DEPTH:
        "A real exchange but undecidable statically: target origin or origin check coming from a variable, handler defined elsewhere, data of unknown origin. Escalate to a human; never reject for this reason alone.",
      REJECT:
        "Clear false positive only: emission to a fixed, explicit origin, constant and non-sensitive data, reception with a strict origin check, or library code (analytics SDK, third-party widget).",
    },
    reasonQuestion:
      "Assuming this lead is a false positive to reject, what would be its single reason? Ignore this question if the verdict is not REJECT.",
    reasons: {
      LITERAL_SOURCE: "The data sent is constant and non-sensitive.",
      NOT_A_SINK:
        "Not an exchange of messages between windows (Worker, internal MessageChannel, event with the same name).",
      VENDORED_LIB:
        "Code of a third-party SDK or widget (analytics, chat, payment), not application code.",
      READ_ONLY:
        "The handler reads the received data without doing anything exploitable with it.",
      SANITIZED:
        "Fixed target origin, or event.origin strictly compared to an expected origin.",
    },
  },
  lines: {
    emitterData: "[Role] emission: this postMessage argument is the data sent.",
    emitterTargetOrigin:
      "[Role] emission: this postMessage argument is the target origin.",
    emitterOtherArgument: (index) =>
      `[Role] emission: argument #${index} of postMessage (transferred objects).`,
    receiverMessage: (analyzer) =>
      `[Role] reception: message handler (${analyzer}); the followed value is the function that processes event.data.`,
    receiverHashChange:
      "[Role] reception: hashchange handler; it reacts to location.hash, which the attacker sets in the link.",
  },
  analyzerGuidance: {
    [POSTMESSAGE_ANALYZER_NAME]:
      "Emission: the risk is sending sensitive data with targetOrigin `*`: a malicious site can change the location of the target window without the sender knowing, and intercept the message. An exact origin as targetOrigin prevents this interception.",
    [ONMESSAGE_ANALYZER_NAME]:
      "Reception: a handler with no event.origin check, or with a bypassable one (indexOf, startsWith, includes, an unanchored regular expression), accepts messages from any window. What matters next: what the handler does with event.data (HTML, navigation, request, storage).",
    [ADD_EVENT_LISTENER_ANALYZER_NAME]:
      "Event listener: for `message`, same rules as an onmessage handler (event.origin check, then use of event.data).",
    [ONHASHCHANGE_ANALYZER_NAME]:
      "The URL hash (the part after #) is entirely chosen by whoever sends the link, and hashchange fires when it changes; not when pushState or replaceState modifies it. What matters: what the handler does with location.hash.",
  },
};
