"use client";

import type { FfaEntry } from "@/database/ffa";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";

async function responseJson(response: Response) {
  const body = await response.json();
  if (!response.ok) throw new Error(body.error ?? "La requête a échoué.");
}

function scoresFor(entries: FfaEntry[]): Record<string, string> {
  return Object.fromEntries(
    entries.flatMap((entry) =>
      entry.match_scores.map((score, index) => [
        `${entry.team_id}:${index}`,
        score === null ? "" : String(score),
      ]),
    ),
  );
}

export default function FfaAdminScores({
  tournamentId,
  lobbyId,
  entries,
}: {
  tournamentId: number;
  lobbyId: number;
  entries: FfaEntry[];
}) {
  const router = useRouter();
  const matchCount = entries[0]?.match_scores.length ?? 0;
  const [scores, setScores] = useState(() => scoresFor(entries));
  const [savingMatch, setSavingMatch] = useState<number | null>(null);
  const [error, setError] = useState("");

  useEffect(() => setScores(scoresFor(entries)), [entries]);

  async function saveMatch(matchNumber: number) {
    setError("");
    const updatedEntries: { team_id: number; score: number }[] = [];
    for (const entry of entries) {
      const rawScore = scores[`${entry.team_id}:${matchNumber - 1}`]?.trim() ?? "";
      const score = Number(rawScore);
      if (!rawScore || !Number.isFinite(score)) {
        setError(`Entre un score valide pour chaque équipe du match ${matchNumber}.`);
        return;
      }
      updatedEntries.push({ team_id: entry.team_id, score });
    }

    setSavingMatch(matchNumber);
    try {
      await responseJson(
        await fetch("/api/nicelan/admin/ffa-scores", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            tournament_id: tournamentId,
            lobby_id: lobbyId,
            match_number: matchNumber,
            entries: updatedEntries,
          }),
        }),
      );
      router.refresh();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Impossible d'enregistrer les scores.");
    } finally {
      setSavingMatch(null);
    }
  }

  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h4 className="text-xl font-bold">Saisie des scores</h4>
        <p className="text-sm opacity-70">Les scores saisis ici remplacent ceux du match.</p>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full min-w-max text-left text-xl">
          <thead>
            <tr className="border-b-2 border-primary">
              <th scope="col" className="py-2 pr-6">Équipe</th>
              {Array.from({ length: matchCount }, (_, index) => (
                <th scope="col" key={index} className="px-4 py-2 text-right">
                  <div className="flex flex-col items-end gap-2">
                    <span>Match {index + 1}</span>
                    <button
                      type="button"
                      disabled={savingMatch !== null}
                      onClick={() => void saveMatch(index + 1)}
                      className="button-feedback border border-primary px-2 py-1 text-sm font-bold disabled:opacity-50"
                    >
                      {savingMatch === index + 1 ? "Enregistrement…" : "Enregistrer"}
                    </button>
                  </div>
                </th>
              ))}
              <th scope="col" className="py-2 pl-4 text-right">Total</th>
            </tr>
          </thead>
          <tbody>
            {entries.map((entry) => (
              <tr key={entry.team_id} className="border-b border-primary/30">
                <th scope="row" className="py-2 pr-6 text-left font-normal">
                  {entry.placement ?? "—"}. {entry.label}
                </th>
                {entry.match_scores.map((score, index) => (
                  <td key={index} className="px-4 py-2 text-right">
                    <input
                      type="number"
                      step="any"
                      value={scores[`${entry.team_id}:${index}`] ?? ""}
                      aria-label={`${entry.label}, match ${index + 1}`}
                      onChange={(event) =>
                        setScores((current) => ({
                          ...current,
                          [`${entry.team_id}:${index}`]: event.target.value,
                        }))
                      }
                      className="w-28 border border-primary bg-background px-2 py-1 text-right"
                    />
                    {score === null && <span className="sr-only">Score manquant</span>}
                  </td>
                ))}
                <td className="py-2 pl-4 text-right font-bold">{entry.score ?? "…"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {error && <p role="alert" className="mt-3 border border-secondary p-3">{error}</p>}
    </div>
  );
}
