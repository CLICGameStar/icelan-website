import { throwError } from "@/discord/error";
import { openDatabase } from "./main"
import { DBBingoEntry, DBParticipant } from "./model";

export type BingoEntry = {
    name: string
    index: number,
    mapping: number,
    points: number
}

export async function addBingoEntryToDB(entry: BingoEntry) {
    (await openDatabase()).prepare(
        "INSERT OR REPLACE INTO bingo(id, mapping, \"name\", points) VALUES(?, ?, ?, ?)"
    ).run(entry.index, entry.mapping, entry.name, entry.points);
}

export async function getBingoEntry(index: number): Promise<BingoEntry> {
    return (await openDatabase()).prepare<number, DBBingoEntry>(
        `SELECT * FROM bingo WHERE id = ?`
    ).get(index) ?? throwError({
        type: "invalid_data",
        source: "user",
        message: `Wrong index given ${index}`
    });
}

export async function validateParticipantBingoEntry(pID: number, bingoID: number) {
    (await openDatabase()).prepare(
        `UPDATE participants_bingos SET completed = ? WHERE bingo_id = ? AND participant_id = ?`
    ).run(1, bingoID, pID);
}

export async function initParticipantsBingos() {
    const db = await openDatabase();
    const pIDs = db.prepare<unknown[], DBParticipant>(
        "SELECT * FROM participants"
    ).all().map(p => p.id);

    for (const pID of pIDs) {
        const bingoEntriesIndex = db.prepare<unknown[], DBBingoEntry>(
            "SELECT * FROM bingo"
        ).all().map(e => e.mapping);

        for (const bingoID of bingoEntriesIndex) {
            db.prepare(
                `INSERT OR REPLACE INTO participants_bingos (participant_id, bingo_id, completed) VALUES (?, ?, ?)`
            ).run(pID, bingoID, 0);
        }
    }
}