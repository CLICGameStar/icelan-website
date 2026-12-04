"use client";

import type { SpeedrunEntry } from "@/database/speedrun";
import { formatTime } from "@/database/time";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState, type FormEvent } from "react";

type ParticipantOption = { id: number; username: string };

async function responseJson(response: Response) {
  const body = await response.json();
  if (!response.ok) throw new Error(body.error ?? "La requête a échoué.");
}

function timesFor(entries: SpeedrunEntry[]): Record<string, string> {
  return Object.fromEntries(
    entries.flatMap((entry) =>
      entry.map_times.map((time, index) => [
        `${entry.team_id}:${index}`,
        time === null ? "" : formatTime(time),
      ]),
    ),
  );
}

export default function SpeedrunTimesAdmin({
  tournamentId,
  teamSize,
  mapCount,
  entries,
  participants,
}: {
  tournamentId: number;
  teamSize: number;
  mapCount: number;
  entries: SpeedrunEntry[];
  participants: ParticipantOption[];
}) {
  const router = useRouter();
  const [times, setTimes] = useState(() => timesFor(entries));
  const [savingCell, setSavingCell] = useState<string | null>(null);
  const [savingNew, setSavingNew] = useState(false);
  const [selectedMembers, setSelectedMembers] = useState<string[]>(() =>
    Array.from({ length: teamSize }, () => ""),
  );
  const [newMap, setNewMap] = useState("1");
  const [newTime, setNewTime] = useState("");
  const [teamName, setTeamName] = useState("");
  const [error, setError] = useState("");

  useEffect(() => setTimes(timesFor(entries)), [entries]);

  const usedParticipantIds = useMemo(
    () => new Set(entries.flatMap((entry) => entry.members.map((member) => member.participant_id))),
    [entries],
  );
  const availableParticipants = participants
    .filter((participant) => !usedParticipantIds.has(participant.id))
    .sort((a, b) => a.username.localeCompare(b.username, "fr", { sensitivity: "base" }));

  async function saveExistingTime(entry: SpeedrunEntry, mapIndex: number) {
    const key = `${entry.team_id}:${mapIndex}`;
    const time = times[key]?.trim() ?? "";
    setError("");
    if (!time) {
      setError("Entre un temps avant de l’enregistrer.");
      return;
    }

    setSavingCell(key);
    try {
      await responseJson(
        await fetch("/api/nicelan/admin/speedrun-times", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            tournament_id: tournamentId,
            participant_ids: entry.members.map((member) => member.participant_id),
            map_number: mapIndex + 1,
            time,
          }),
        }),
      );
      router.refresh();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Impossible d'enregistrer ce temps.");
    } finally {
      setSavingCell(null);
    }
  }

  async function addTime(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    const participantIds = selectedMembers.map(Number);
    if (selectedMembers.some((id) => !id) || new Set(participantIds).size !== teamSize) {
      setError("Choisis les membres de l’équipe.");
      return;
    }
    if (teamSize > 1 && !teamName.trim()) {
      setError("Entre un nom d’équipe.");
      return;
    }
    if (!newTime.trim()) {
      setError("Entre un temps.");
      return;
    }

    setSavingNew(true);
    try {
      await responseJson(
        await fetch("/api/nicelan/admin/speedrun-times", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            tournament_id: tournamentId,
            participant_ids: participantIds,
            map_number: Number(newMap),
            time: newTime,
            ...(teamSize > 1 ? { team_name: teamName.trim() } : {}),
          }),
        }),
      );
      setSelectedMembers(Array.from({ length: teamSize }, () => ""));
      setNewMap("1");
      setNewTime("");
      setTeamName("");
      router.refresh();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Impossible d'ajouter ce temps.");
    } finally {
      setSavingNew(false);
    }
  }

  return (
    <section className="outline outline-primary p-(--gap-s)">
      <h3 className="mb-3 text-2xl font-bold">Administration des temps</h3>
      <form onSubmit={addTime} className="mb-6 flex flex-wrap items-end gap-3">
        {selectedMembers.map((selected, index) => (
          <label key={index} className="flex flex-col gap-1">
            <span>{teamSize === 1 ? "Participant·e" : `Membre ${index + 1}`}</span>
            <select
              value={selected}
              onChange={(event) =>
                setSelectedMembers((current) =>
                  current.map((member, memberIndex) =>
                    memberIndex === index ? event.target.value : member,
                  ),
                )
              }
              required
              className="max-w-56 border border-primary bg-background px-3 py-2"
            >
              <option value="">Choisir…</option>
              {availableParticipants.map((participant) => (
                <option
                  key={participant.id}
                  value={participant.id}
                  disabled={selectedMembers.some(
                    (member, memberIndex) =>
                      memberIndex !== index && member === String(participant.id),
                  )}
                >
                  {participant.username}
                </option>
              ))}
            </select>
          </label>
        ))}
        {teamSize > 1 && (
          <label className="flex flex-col gap-1">
            <span>Nom d’équipe</span>
            <input
              type="text"
              value={teamName}
              onChange={(event) => setTeamName(event.target.value)}
              maxLength={100}
              required
              className="w-48 border border-primary bg-background px-3 py-2"
            />
          </label>
        )}
        <label className="flex flex-col gap-1">
          <span>Carte</span>
          <select
            value={newMap}
            onChange={(event) => setNewMap(event.target.value)}
            className="border border-primary bg-background px-3 py-2"
          >
            {Array.from({ length: mapCount }, (_, index) => (
              <option key={index} value={index + 1}>Carte {index + 1}</option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1">
          <span>Temps</span>
          <input
            type="text"
            value={newTime}
            onChange={(event) => setNewTime(event.target.value)}
            placeholder="1:23.456"
            required
            className="w-36 border border-primary bg-background px-3 py-2"
          />
        </label>
        <button
          type="submit"
          disabled={savingNew || availableParticipants.length < teamSize}
          className="button-feedback border border-primary px-4 py-2 font-bold disabled:opacity-50"
        >
          {savingNew ? "Enregistrement…" : "Ajouter le temps"}
        </button>
      </form>

      {entries.length === 0 ? (
        <p>Aucun temps enregistré. Ajoute un participant ou une équipe ci-dessus.</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-max text-left">
            <thead>
              <tr className="border-b-2 border-primary">
                <th scope="col" className="py-2 pr-6">Participant·e / équipe</th>
                {Array.from({ length: mapCount }, (_, index) => (
                  <th scope="col" key={index} className="px-3 py-2 text-right">
                    Carte {index + 1}
                  </th>
                ))}
                <th scope="col" className="py-2 pl-4 text-right">Total</th>
              </tr>
            </thead>
            <tbody>
              {entries.map((entry) => (
                <tr key={entry.team_id} className="border-b border-primary/30">
                  <th scope="row" className="py-2 pr-6 text-left font-normal">
                    {entry.label}
                  </th>
                  {entry.map_times.map((time, mapIndex) => {
                    const key = `${entry.team_id}:${mapIndex}`;
                    return (
                      <td key={mapIndex} className="px-3 py-2 text-right">
                        <div className="flex items-center justify-end gap-2">
                          <input
                            type="text"
                            value={times[key] ?? ""}
                            onChange={(event) =>
                              setTimes((current) => ({ ...current, [key]: event.target.value }))
                            }
                            aria-label={`${entry.label}, carte ${mapIndex + 1}`}
                            placeholder="1:23.456"
                            className="w-32 border border-primary bg-background px-2 py-1 text-right"
                          />
                          <button
                            type="button"
                            disabled={savingCell !== null}
                            onClick={() => void saveExistingTime(entry, mapIndex)}
                            className="button-feedback border border-primary px-2 py-1 text-sm disabled:opacity-50"
                          >
                            {savingCell === key ? "…" : "Enregistrer"}
                          </button>
                        </div>
                        {time === null && <span className="sr-only">Temps manquant</span>}
                      </td>
                    );
                  })}
                  <td className="py-2 pl-4 text-right font-bold">{formatTime(entry.time)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {error && <p role="alert" className="mt-3 border border-secondary p-3">{error}</p>}
    </section>
  );
}
