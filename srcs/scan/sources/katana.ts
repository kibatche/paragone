/**
 * @author [A likely boring stuff made by] Shevek
 * @desc katana.ts : source `--analyze-katana`, les réponses JavaScript d'un JSONL de katana. Le corps
 *       est minifié : il est beautifié, pour que les lignes aient un sens.
 */

import * as z from "zod";
import { beautify } from "../beautify";
import type { SourceEntry } from "./types";

const JS_CONTENT_TYPE = /^\s*(?:application|text)\/(?:x-)?(?:java|ecma)script/i;

const KatanaLineSchema = z.object({
  timestamp: z.string().nullish(),
  request: z.object({
    endpoint: z.string(),
    source: z.string().nullish(),
  }),
  response: z
    .object({
      headers: z.record(z.string(), z.string()).nullish(),
      body: z.string().nullish(),
    })
    .nullish(),
});

/** @brief Valeur de l'en-tête `name`, sans tenir compte de la casse. */
function headerOf(
  headers: Record<string, string> | null | undefined,
  name: string,
): string | undefined {
  const wanted = name.toLowerCase();
  return Object.entries(headers ?? {}).find(
    ([key]) => key.toLowerCase() === wanted,
  )?.[1];
}

/** @brief Hôte d'une URL, null si ce n'en est pas une. */
export function hostnameOf(url: string): string | null {
  return URL.canParse(url) ? new URL(url).hostname : null;
}

/** @brief Une ligne du JSONL, validée ; `where` (fichier:ligne) nomme la ligne dans l'erreur. */
function parseLine(line: string, where: string) {
  const parsed = KatanaLineSchema.safeParse(JSON.parse(line));
  if (!parsed.success) {
    throw new Error(
      `Error [katanaEntries]: ${where} n'est pas une ligne de katana : ${parsed.error.message}`,
    );
  }
  return parsed.data;
}

/** @brief Les lignes du fichier avec leur position en octets, une à la fois ; mémoire bornée par la plus longue ligne. */
async function* linesWithOffsets(
  path: string,
): AsyncGenerator<{ line: string; start: number; end: number }> {
  const NEWLINE = 10;
  let pending = Buffer.alloc(0);
  let pendingStart = 0;
  const emit = (bytes: Buffer, start: number) => ({
    line: bytes.toString("utf8"),
    start,
    end: start + bytes.length,
  });
  for await (const chunk of Bun.file(path).stream()) {
    pending = Buffer.concat([pending, chunk]);
    let newline: number;
    while ((newline = pending.indexOf(NEWLINE)) !== -1) {
      yield emit(pending.subarray(0, newline), pendingStart);
      pendingStart += newline + 1;
      pending = pending.subarray(newline + 1);
    }
  }
  if (pending.length > 0) yield emit(pending, pendingStart);
}

/**
 * @brief Les réponses JS du JSONL. Une URL vue plusieurs fois garde sa dernière réponse.
 *        Le fichier est lu en flux ; seule la position de chaque ligne est gardée, le corps est relu à l'analyse.
 * @throws si une ligne n'est pas du JSON de katana, avec son numéro.
 */
export async function katanaEntries(jsonlPath: string): Promise<SourceEntry[]> {
  const byUrl = new Map<string, SourceEntry>();
  let lineNumber = 0;
  for await (const { line, start, end } of linesWithOffsets(jsonlPath)) {
    const where = `${jsonlPath}:${++lineNumber}`;
    if (line.trim() === "") continue;
    const { timestamp, request, response } = parseLine(line, where);
    const contentType = headerOf(response?.headers, "content-type");
    if (!response?.body || !contentType || !JS_CONTENT_TYPE.test(contentType))
      continue;
    byUrl.set(request.endpoint, {
      url: request.endpoint,
      filePath: null,
      hostname: hostnameOf(request.endpoint),
      referrer: request.source ?? null,
      timestamp: timestamp ?? null,
      source: "katana",
      read: async () => {
        const text = await Bun.file(jsonlPath).slice(start, end).text();
        const body = parseLine(text, where).response?.body;
        return beautify(body ?? "");
      },
    });
  }
  return [...byUrl.values()];
}
