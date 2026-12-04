
import "dotenv/config";

import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { pool } from "../config/database.js";

const CURRENT_BASELINE = 11;

// The actual historical filename differs from its database record.
const LEGACY_NAME_MAP: Record<string, string> = {
  "004_create_audit_logs_table.sql": "004_create_audit_logs.sql",
};

async function runMigrations(): Promise<void> {
  const currentFile = fileURLToPath(import.meta.url);
  const currentDirectory = path.dirname(currentFile);
  const migrationsDirectory = path.resolve(
    currentDirectory,
    "../../migrations",
  );

  const client = await pool.connect();

  try {
    // Prevent two migration processes from running simultaneously.
    await client.query("SELECT pg_advisory_lock(20261203, 1)");

    const files = (await readdir(migrationsDirectory))
      .filter((file) => /^\d+_.+\.sql$/i.test(file))
      .sort((a, b) => {
        const numberA = Number(a.match(/^(\d+)/)?.[1]);
        const numberB = Number(b.match(/^(\d+)/)?.[1]);
        return numberA - numberB;
      });

    const historyResult = await client.query<{
      migration_name: string;
    }>("SELECT migration_name FROM schema_migrations");

    const appliedMigrations = new Set(
      historyResult.rows.map((row) => row.migration_name),
    );

    // Verify that the existing database baseline is complete.
    for (const file of files) {
      const version = Number(file.match(/^(\d+)/)?.[1]);

      if (version > CURRENT_BASELINE) {
        continue;
      }

      const expectedHistoryName = LEGACY_NAME_MAP[file] ?? file;

      if (!appliedMigrations.has(expectedHistoryName)) {
        throw new Error(
          `Legacy migration is missing from history: ${file}. ` +
            "Automatic execution is disabled for migrations 001–011.",
        );
      }
    }

    // Execute only new migrations (012 onward).
    for (const file of files) {
      const version = Number(file.match(/^(\d+)/)?.[1]);

      if (version <= CURRENT_BASELINE) {
        continue;
      }

      if (appliedMigrations.has(file)) {
        console.log(`Already applied: ${file}`);
        continue;
      }

      const sql = await readFile(
        path.join(migrationsDirectory, file),
        "utf8",
      );

      // New migrations must not manage their own transactions.
      if (/^\s*(BEGIN|COMMIT|ROLLBACK)\s*;/im.test(sql)) {
        throw new Error(
          `${file} contains transaction statements. ` +
            "Remove BEGIN/COMMIT/ROLLBACK; the runner manages transactions.",
        );
      }

      console.log(`Applying: ${file}`);

      await client.query("BEGIN");

      try {
        await client.query(sql);

        await client.query(
          `INSERT INTO schema_migrations (migration_name)
           VALUES ($1)`,
          [file],
        );

        await client.query("COMMIT");

        appliedMigrations.add(file);
        console.log(`Successfully applied: ${file}`);
      } catch (error) {
        await client.query("ROLLBACK");
        throw error;
      }
    }

    console.log("Migration process completed.");
  } finally {
    try {
      await client.query("SELECT pg_advisory_unlock(20261203, 1)");
    } finally {
      client.release();
      await pool.end();
    }
  }
}

runMigrations().catch((error: unknown) => {
  console.error("Migration failed:");

  if (error instanceof Error) {
    console.error(error.message);
  } else {
    console.error(error);
  }

  process.exitCode = 1;
});
