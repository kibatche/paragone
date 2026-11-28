/**
 * @author [A likely boring stuff made by] kbtch_ + Shevek
 * @desc scan.ts : passe AST sur chaque JS des sources (dossiers, bases jxscout, JSONL katana) : matches,
 *       leads et contenu inscrits en base, un fichier par transaction. Incrémental : un fichier dont
 *       l'empreinte n'a pas changé est sauté.
 */
import { SHA256 } from "bun";
import { errorMessage } from "../errors/error_message";
import { countRows, getFileState, saveFileScan } from "../db/scan.ts";
import { log, logEvent } from "../cli/log/log.ts";
import { analyzeSource, sourceOfName } from "../analyze/analyzer.ts";
import type { FileOutcome, ScanSummary } from "./types.ts";
import { config, describeSources, hasScanSources } from "../config/config.ts";
import { dirEntries } from "./sources/dir.ts";
import { jxscoutEntries } from "./sources/jxscout.ts";
import { katanaEntries } from "./sources/katana.ts";
import type { SourceEntry } from "./sources/types.ts";

/**
 * @brief Le fichier est invalide en tant que JavaScript, donc non analysable.
 *
 * Le parseur tolère une redéclaration (`const a; const a;`), mais le calcul des portées de Babel la
 * refuse par un `TypeError` : pour le scan c'est la même condition qu'une erreur de syntaxe, et un
 * seul fichier ne doit pas interrompre le corpus.
 */
function isInvalidSource(error: unknown): error is Error {
  return (
    error instanceof SyntaxError ||
    (error instanceof TypeError &&
      error.message.startsWith("Duplicate declaration"))
  );
}

/** Vrai si le contenu commence, espaces exclus, par une balise (`<!doctype`, `<html>`…) : ce n'est pas du JavaScript. */
function isMarkupContent(content: string): boolean {
  return content.trimStart().startsWith("<");
}

/** Nom d'un fichier dans les messages : son URL, sinon son chemin. */
function labelOf(entry: SourceEntry): string {
  return entry.url ?? entry.filePath ?? "(fichier sans identité)";
}

/**
 * @brief Analyse un fichier et l'inscrit en base.
 * @return L'état du fichier, et le nombre de leads ajoutés.
 */
async function scanEntry(
  entry: SourceEntry,
): Promise<{ outcome: FileOutcome; added: number }> {
  const { read, ...origin } = entry;
  const label = labelOf(entry);

  let content: string;
  try {
    content = await read();
  } catch (e) {
    const error = errorMessage(e);
    log(`[scan] ⚠️  ${label} : ${error}`);
    saveFileScan({
      ...origin,
      sha256: "",
      status: "read_error",
      error,
      content: null,
      matches: [],
    });
    return { outcome: "read_error", added: 0 };
  }

  const sha256 = SHA256.hash(content, "hex").toString();
  const known = getFileState(entry);
  if (known?.sha256 === sha256 && known.hasContent)
    return { outcome: "unchanged", added: 0 };

  const file = { ...origin, sha256, content };

  if (isMarkupContent(content)) {
    saveFileScan({ ...file, status: "not_js", matches: [] });
    return { outcome: "not_js", added: 0 };
  }

  try {
    const matches = analyzeSource(sourceOfName(label, content));
    const added = saveFileScan({ ...file, status: "ok", matches });

    return { outcome: "ok", added };
  } catch (e) {
    if (!isInvalidSource(e)) throw e;

    log(`[scan] ⚠️  ${label} : ${e.message}`);

    saveFileScan({
      ...file,
      status: "parse_error",
      error: e.message,
      matches: [],
    });

    return { outcome: "parse_error", added: 0 };
  }
}

/** @brief Les JS de toutes les sources de `config`, dossiers d'abord. */
async function collectEntries(): Promise<SourceEntry[]> {
  const entries: SourceEntry[] = [];
  for (const dir of config.analyzeDir) entries.push(...(await dirEntries(dir)));
  for (const db of config.analyzeJxscout) entries.push(...jxscoutEntries(db));
  for (const jsonl of config.analyzeKatana)
    entries.push(...(await katanaEntries(jsonl)));
  return entries;
}

/**
 * @brief Scanne tous les JS des sources de `config`.
 * @param onProgress Appelé après chaque fichier.
 */
export async function ensureScan(
  onProgress?: (done: number, total: number, file: string) => void,
): Promise<ScanSummary> {
  if (!hasScanSources(config)) throw new Error("<analyze> : non renseigné.");
  log(`[scan] ${describeSources(config)}${config.reset ? " (forcé)" : ""} …`);

  const entries = await collectEntries();

  const summary: ScanSummary = {
    files: entries.length,
    scanned: 0,
    unchanged: 0,
    notJs: 0,
    parseErrors: 0,
    readErrors: 0,
    addedLeads: 0,
  };

  let done = 0;

  for (const entry of entries) {
    const { outcome, added } = await scanEntry(entry);
    summary.addedLeads += added;
    if (outcome === "unchanged") summary.unchanged++;
    else if (outcome === "not_js") summary.notJs++;
    else if (outcome === "parse_error") summary.parseErrors++;
    else if (outcome === "read_error") summary.readErrors++;
    else summary.scanned++;
    done++;
    onProgress?.(done, entries.length, labelOf(entry));
  }

  log(
    `[scan] terminé : ${summary.files} fichiers : ${summary.scanned} analysés, ` +
      `${summary.unchanged} inchangés, ${summary.notJs} non-JS, ${summary.parseErrors} en erreur de parsing, ` +
      `${summary.readErrors} illisibles ; ${summary.addedLeads} leads ajoutés (${countRows("leads")} en base).`,
  );

  logEvent("scan", {
    analyzeDir: config.analyzeDir,
    analyzeJxscout: config.analyzeJxscout,
    analyzeKatana: config.analyzeKatana,
    ...summary,
  });

  return summary;
}
