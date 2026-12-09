// Save migrations. MIGRATIONS[i] upgrades a save from saveVersion i + 1 to
// i + 2. To change the save format: bump SAVE_VERSION, append one migration
// that turns the previous shape into the new one, and add a fixture of the old
// shape to the persistence tests. Never edit a migration that has shipped.

/** The current save format. */
export const SAVE_VERSION = 1;

export type Migration = (save: Record<string, unknown>) => Record<string, unknown>;

export const MIGRATIONS: readonly Migration[] = [];

/**
 * Brings a raw save up to `current` by running each migration in turn. Throws
 * on a save from a newer build (never silently drop a player's progress).
 */
export function migrate(raw: Record<string, unknown>, migrations: readonly Migration[] = MIGRATIONS, current = SAVE_VERSION): Record<string, unknown> {
  const from = raw["saveVersion"];
  if (typeof from !== "number" || !Number.isInteger(from) || from < 1) throw new Error("Not a Rube save (saveVersion missing)");
  if (from > current) throw new Error(`This save is from a newer version of Rube (save format ${from}, this build reads up to ${current})`);
  let save = raw;
  for (let v = from; v < current; v++) {
    const step = migrations[v - 1];
    if (!step) throw new Error(`No migration from save format ${v} to ${v + 1}`);
    save = { ...step(save), saveVersion: v + 1 };
  }
  return save;
}
