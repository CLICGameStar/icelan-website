import { throwError } from "@/discord/error";
import { openDatabase } from "./main"
import { DBBingoEntry } from "./model";

export type BingoEntry = {
    name: string
    index: number,
    mapping: number,
    points: number
}

export async function addBingoEntryToDB(entry: BingoEntry) {
    (await openDatabase()).prepare(
        "INSERT OR REPLACE INTO bingo(\"index\", mapping, \"name\", points) VALUES(?, ?, ?, ?)"
    ).run(entry.index, entry.mapping, entry.name, entry.points);
}

export async function getBingoEntry(index: number): Promise<BingoEntry> {
    return (await openDatabase()).prepare<number, DBBingoEntry>(
        `SELECT * FROM bingo WHERE "index" = ?`
    ).get(index) ?? throwError({
        type: "invalid_data",
        source: "user",
        message: `Wrong index given ${index}`
    });
}

export async function validateParticipantBingoEntry(pID: number, index: number) {
    (await openDatabase()).prepare(
        `UPDATE bingo_${pID} SET validated = ? WHERE "index" = ?`
    ).run(1, index);
}

export async function createParticipantsBingos() {
    const db = await openDatabase();
    const ids = db.prepare<unknown[], {id: number}>(
        "SELECT id FROM participants"
    ).all();
    
    for (const {id} of ids) {
        db.prepare(
            `CREATE TABLE IF NOT EXISTS bingo_${id} (
                "index" INTEGER PRIMARY KEY,
                validated INTEGER NOT NULL DEFAULT 0 CHECK (validated IN (0, 1))
            )`
        ).run();

        const bingoEntriesIndex = db.prepare<unknown[], {idx: number}>(
            "SELECT \"index\" FROM bingo"
        ).all();

        for (const {idx} of bingoEntriesIndex) {
            db.prepare(
                `INSERT OR REPLACE INTO bingo_${id} ("index", validated) VALUES (?, ?)`
            ).run(idx, 0);
        }
    }
}