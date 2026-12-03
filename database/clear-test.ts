import assert from "node:assert/strict";
import sqlite3 from "better-sqlite3";
import { mkdtemp, rm } from "node:fs/promises";
import { spawnSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { archiveAndClearDatabase, openDatabase } from "./main";

async function verifyClearedRestart() {
  const database = await openDatabase();
  assert.equal(
    (database.prepare("SELECT COUNT(*) AS count FROM participants").get() as { count: number }).count,
    0,
    "development seed must stay disabled after a reset",
  );
  assert.equal(
    (database.prepare("SELECT COUNT(*) AS count FROM challenge").get() as { count: number }).count,
    25,
    "default bingo challenges are restored",
  );
  assert.deepEqual(database.pragma("foreign_key_check"), []);
  database.close();
}

async function main() {
  if (process.argv[2] === "--verify-cleared-restart") {
    await verifyClearedRestart();
    return;
  }

  const directory = await mkdtemp(join(tmpdir(), "icelan-clear-test-"));
  const databasePath = join(directory, "icelan.db");
  let database: Awaited<ReturnType<typeof openDatabase>> | undefined;
  try {
    process.env.DATABASE_FILE = databasePath;
    if (!Reflect.set(process.env, "NODE_ENV", "development")) {
      throw new Error("Could not set NODE_ENV for the database reset test.");
    }
    database = await openDatabase();
    assert.ok(
      (database.prepare("SELECT COUNT(*) AS count FROM participants").get() as { count: number }).count > 0,
      "development seed is present before reset",
    );

    const archivePath = await archiveAndClearDatabase();
    assert.equal(
      (database.prepare("SELECT COUNT(*) AS count FROM participants").get() as { count: number }).count,
      0,
    );
    assert.equal(
      (database.prepare("SELECT COUNT(*) AS count FROM tournaments").get() as { count: number }).count,
      0,
    );
    assert.equal(
      (database.prepare("SELECT COUNT(*) AS count FROM challenge").get() as { count: number }).count,
      25,
    );

    const archive = new sqlite3(archivePath, { readonly: true, fileMustExist: true });
    try {
      assert.ok(
        (archive.prepare("SELECT COUNT(*) AS count FROM participants").get() as { count: number }).count > 0,
        "archive retains the old participant data",
      );
      assert.ok(
        (archive.prepare("SELECT COUNT(*) AS count FROM tournaments").get() as { count: number }).count > 0,
        "archive retains the old tournament data",
      );
    } finally {
      archive.close();
    }

    database.close();
    database = undefined;
    const restart = spawnSync(
      "npx",
      ["tsx", "database/clear-test.ts", "--verify-cleared-restart"],
      {
        cwd: process.cwd(),
        encoding: "utf8",
        env: { ...process.env, DATABASE_FILE: databasePath, NODE_ENV: "development" },
      },
    );
    assert.equal(
      restart.status,
      0,
      `reopening the database failed to preserve the reset:\n${restart.stdout}\n${restart.stderr}`,
    );
  } finally {
    if (database?.open) database.close();
    await rm(directory, { recursive: true, force: true });
  }

  console.log("Database archive and reset tests passed.");
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
