import { log } from "../cli/log/log";
import { getDatabase } from "../db/db";

export function handleSignalBeforeExit(): never {
  try {
    getDatabase().close();
    log("[LOG] Base de données fermée avec succès.");
    process.exit(0);
  } catch (e) {
    console.error(
      "[ERROR] Impossible de fermer la base de données.",
      e instanceof Error ? e.message : e,
    );
    process.exit(1);
  }
}
