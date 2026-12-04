"use client";

import type { ManualRankingEntry } from "@/database/manual";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";

async function responseJson(response: Response) {
  const body = await response.json();
  if (!response.ok) throw new Error(body.error ?? "La requête a échoué.");
}

export default function ManualRankingAdmin({
  tournamentId,
  initialEntries,
}: {
  tournamentId: number;
  initialEntries: ManualRankingEntry[];
}) {
  const router = useRouter();
  const [entries, setEntries] = useState(initialEntries);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => setEntries(initialEntries), [initialEntries]);

  function moveEntry(index: number, direction: -1 | 1) {
    setEntries((current) => {
      const next = [...current];
      const destination = index + direction;
      [next[index], next[destination]] = [next[destination], next[index]];
      return next;
    });
  }

  async function saveRanking() {
    setError("");
    setSaving(true);
    try {
      await responseJson(
        await fetch("/api/nicelan/admin/manual-ranking", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            tournament_id: tournamentId,
            ordered_team_ids: entries.map((entry) => entry.team_id),
          }),
        }),
      );
      router.refresh();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Impossible d'enregistrer le classement.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="outline outline-primary p-(--gap-s)">
      <h3 className="mb-3 text-2xl font-bold">Classement manuel</h3>
      <p className="mb-3 opacity-70">Déplace les équipes pour choisir l’ordre, puis enregistre.</p>
      <ol className="max-w-3xl">
        {entries.map((entry, index) => (
          <li key={entry.team_id} className="flex items-center gap-3 border-b border-primary/30 py-2">
            <span className="min-w-0 flex-1">{index + 1}. {entry.label}</span>
            <button
              type="button"
              disabled={index === 0}
              onClick={() => moveEntry(index, -1)}
              aria-label={`Monter ${entry.label}`}
              className="button-feedback border border-primary px-3 py-1 disabled:opacity-40"
            >
              ↑
            </button>
            <button
              type="button"
              disabled={index === entries.length - 1}
              onClick={() => moveEntry(index, 1)}
              aria-label={`Descendre ${entry.label}`}
              className="button-feedback border border-primary px-3 py-1 disabled:opacity-40"
            >
              ↓
            </button>
          </li>
        ))}
      </ol>
      <button
        type="button"
        disabled={saving || entries.length === 0}
        onClick={() => void saveRanking()}
        className="button-feedback mt-4 border border-primary px-4 py-2 font-bold disabled:opacity-50"
      >
        {saving ? "Enregistrement…" : "Enregistrer le classement"}
      </button>
      {error && <p role="alert" className="mt-3 border border-secondary p-3">{error}</p>}
    </section>
  );
}
