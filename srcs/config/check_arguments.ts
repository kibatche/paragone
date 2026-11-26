import { IMPACT_CLASSES } from "../analyze/constants/lead";
import { Command, Option, type OptionValues } from "commander";
import type { ZodType } from "zod";
import { PartialProjectSchema } from "./types";
import { EXPORT_SELECTS, SERVER_OPTIONS } from "./constants";

export function isClassesCorrect(classes: string[]): boolean {
  let correctClasses = false;
  if (classes) {
    correctClasses = classes.length > 0;
    (classes as string[]).forEach((cls) => {
      if (
        (IMPACT_CLASSES as readonly string[]).includes(cls.toUpperCase()) ===
          true ||
        cls.toUpperCase() === "ALL"
      ) {
        return;
      } else {
        correctClasses = false;
      }
    });
  }
  return correctClasses;
}

/** @description Valeur par défaut d'un membre d'un schéma */
function defaultOf(field: ZodType): string {
  return String(field.parse(undefined));
}

/** @description Accumule une option répétable dont chaque valeur peut être une liste séparée par des virgules */
function collectList(value: string, previous: string[] = []): string[] {
  const items = value
    .split(",")
    .map((item) => item.trim())
    .filter((item) => item !== "");
  return [...previous, ...items];
}

/** @description Accumule une option répétable de chemins : une virgule fait partie d'un chemin. */
function collectPaths(value: string, previous: string[] = []): string[] {
  return [...previous, value];
}

function withGroup(heading: string, options: Option[]): Option[] {
  return options.map((option) => option.helpGroup(heading));
}

function projectOptions(): Option[] {
  return [
    new Option(
      "-p, --project-path <dir>",
      "Dossier du projet (défaut : dossier courant)",
    ),
    new Option(
      "-n, --project-name <name>",
      "Nom du projet (défaut : nom du dossier)",
    ),
  ];
}

function analysisOptions(): Option[] {
  return [
    new Option(
      "-a, --analyze-dir <path...>",
      "Dossier ou fichier JS à scanner. Répétable",
    ).argParser(collectPaths),
    new Option(
      "--analyze-jxscout <db...>",
      "Base jxscout (db.sql) dont les JS sont scannés. Répétable",
    ).argParser(collectPaths),
    new Option(
      "--analyze-katana <jsonl...>",
      "Sortie JSONL de katana dont les JS sont scannés. Répétable",
    ).argParser(collectPaths),
    new Option(
      "-c, --classes <classes...>",
      `Classes de vulnérabilité à envoyer au juge, parmi : ${IMPACT_CLASSES.join(", ")}, ALL. Insensible à la casse, répétable ou séparée par des virgules (défaut : toutes)`,
    ).argParser(collectList),
    new Option("--no-scan", "Saute le scan du dossier"),
  ];
}

function judgeOptions(): Option[] {
  return [
    new Option(
      "-j, --judge",
      "Lance le juge pour ce run. Ne supprime aucune donnée pré-existante",
    ),
    new Option(
      "-b, --batch <n>",
      `Nombre de dossier(s) à envoyer au juge, strictement entre 0 et 10 (défaut : ${defaultOf(PartialProjectSchema.shape.batch)})`,
    ),
  ];
}

function outputOptions(): Option[] {
  return [
    new Option(
      "--jsonl <file>",
      "Écrit la file de triage dans le fichier <file>, au format jsonl.",
    ),
    new Option(
      "--export-select <select>",
      `Leads écrits par --jsonl : all (tous, hors doublons et littéraux), promising (source atteinte ou jugé HIGH/MEDIUM), judged (jugé HIGH, MEDIUM ou IN_DEPTH) (défaut : ${defaultOf(PartialProjectSchema.shape.exportSelect)})`,
    ).choices(EXPORT_SELECTS),
  ];
}

function serverOptions(): Option[] {
  return [
    new Option("-s, --serve", "Lance l'API. Utilisable seul"),
    new Option(
      "-H, --host <ip>",
      `Adresse d'écoute de l'API (défaut : ${defaultOf(PartialProjectSchema.shape.host)})`,
    ),
    new Option(
      "-P, --port <n>",
      `Port d'écoute de l'API (défaut : ${defaultOf(PartialProjectSchema.shape.port)})`,
    ),
    new Option(
      "--cors <origins...>",
      "Origine(s) autorisée(s) à appeler l'API depuis un autre site. Répétable ou séparée par des virgules",
    ).argParser(collectList),
    new Option(
      "--public <dir>",
      "Dossier du frontend servi à la racine de l'API",
    ),
  ];
}

function generalOptions(): Option[] {
  return [
    new Option(
      "-r, --reset",
      "ATTENTION, destructif : détruit la base de données et force un scan du corpus",
    ),
    new Option(
      "--noninteractive",
      "Mode non-interactif : --reset et --project-path s'utilisent sans TTY et sans confirmation",
    ),
  ];
}

export function buildProgram(): Command {
  const program = new Command("paragone");
  const groups = [
    withGroup("Projet :", projectOptions()),
    withGroup("Analyse :", analysisOptions()),
    withGroup("Jugement :", judgeOptions()),
    withGroup("Sortie :", outputOptions()),
    withGroup(
      "Serveur (host, port, cors et public n'ont d'effet qu'avec --serve) :",
      serverOptions(),
    ),
    withGroup("Général :", generalOptions()),
  ];

  for (const option of groups.flat()) {
    program.addOption(option);
  }
  return program;
}

function assertServerOptionsNeedServe(program: Command): void {
  if (program.opts().serve) return;

  const given = SERVER_OPTIONS.filter(
    (name) => program.getOptionValueSource(name) === "cli",
  );
  if (given.length === 0) return;

  const flags = given.map((name) => `--${name}`).join(", ");
  program.error(`${flags} : option sans effet sans --serve.`);
}

function assertAnalyzeGivenToScan(program: Command): void {
  const { analyzeDir, analyzeJxscout, analyzeKatana, scan, serve, reset } =
    program.opts();
  if ([analyzeDir, analyzeJxscout, analyzeKatana].some((s) => s !== undefined))
    return;
  if (reset === true || (scan === true && serve !== true)) {
    program.error(
      "--analyze-dir, --analyze-jxscout ou --analyze-katana : une source est obligatoire pour lancer un scan.",
    );
  }
}

/**
 * @description Renomme `projectPath` et `projectName` (clés Commander) en `paragone_project_path` et
 * `paragone_project_name` (clés des schémas Zod). Une option non fournie n'a pas de clé, pour ne pas
 * écraser la valeur du disque lors de la fusion.
 */
function renameProjectKeys(options: OptionValues): Record<string, unknown> {
  const { projectPath, projectName, ...shared } = options;
  const renamed: Record<string, unknown> = { ...shared };
  if (projectPath !== undefined) renamed.paragone_project_path = projectPath;
  if (projectName !== undefined) renamed.paragone_project_name = projectName;
  return renamed;
}

/** @description Args et surcharges de config de la ligne de commande, bruts : Zod les valide au chargement. */
export function parseCliOptions(argv: string[]): Record<string, unknown> {
  const program = buildProgram();
  program.parse(argv);
  assertServerOptionsNeedServe(program);
  assertAnalyzeGivenToScan(program);
  return renameProjectKeys(program.opts());
}
