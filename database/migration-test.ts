import assert from "node:assert/strict";
import sqlite3 from "better-sqlite3";
import { migrateBingoTables } from "./main";

const database = new sqlite3(":memory:");
database.pragma("foreign_keys = ON");
database.exec(`
  CREATE TABLE participants(id INTEGER PRIMARY KEY);
  INSERT INTO participants(id) VALUES (1);
  CREATE TABLE challenge(
    challenge_id INTEGER PRIMARY KEY AUTOINCREMENT,
    position INTEGER NOT NULL UNIQUE CHECK(position BETWEEN 0 AND 25),
    points INTEGER NOT NULL,
    description TEXT NOT NULL
  );
  INSERT INTO challenge(challenge_id, position, points, description)
    VALUES (6, 6, 12, 'Legacy challenge'), (11, 11, 8, 'Another challenge');
  CREATE TABLE bingos(
    participant_id INTEGER NOT NULL REFERENCES participants(id) ON DELETE CASCADE,
    challenge_id INTEGER NOT NULL REFERENCES challenge(challenge_id) ON DELETE CASCADE,
    PRIMARY KEY (participant_id, challenge_id)
  );
  INSERT INTO bingos(participant_id, challenge_id) VALUES (1, 6);
`);

migrateBingoTables(database);
assert.equal(
  database.prepare("SELECT position FROM challenge WHERE challenge_id = 6").pluck().get(),
  21,
  "linear slot 6 migrates to row 2, column 1",
);
assert.equal(
  database.prepare("SELECT position FROM challenge WHERE challenge_id = 11").pluck().get(),
  31,
);
assert.equal(
  database.prepare("SELECT COUNT(*) FROM bingos WHERE participant_id = 1 AND challenge_id = 6").pluck().get(),
  1,
  "existing participant validations are preserved",
);

migrateBingoTables(database);
assert.equal(
  database.prepare("SELECT position FROM challenge WHERE challenge_id = 6").pluck().get(),
  21,
  "re-running migration does not convert an already-converted coordinate",
);
assert.deepEqual(database.pragma("foreign_key_check"), []);
database.close();

console.log("Bingo migration tests passed.");
