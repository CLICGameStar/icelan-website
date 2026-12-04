"use client";

import { useEffect, useState, type FormEvent } from "react";

type Challenge = {
  challenge_id: number;
  position: number;
  points: number;
  description: string;
};

type Participant = {
  id: number;
  username: string;
  completed_challenge_ids: number[];
  completed_lines: number;
  points: number;
};

type Overview = {
  challenges: Challenge[];
  participants: Participant[];
  line_bonus: number;
};

async function responseJson<T>(response: Response): Promise<T> {
  const body = await response.json();
  if (!response.ok) throw new Error(body.error ?? "La requête a échoué.");
  return body as T;
}

function countCompletedLines(completedIds: Iterable<number>): number {
  const completed = new Set(completedIds);
  let count = 0;
  for (let line = 1; line <= 5; line++) {
    if (
      Array.from({ length: 5 }, (_, col) => line * 10 + col + 1).every((id) =>
        completed.has(id),
      )
    ) {
      count++;
    }
    if (
      Array.from({ length: 5 }, (_, row) => (row + 1) * 10 + line).every((id) =>
        completed.has(id),
      )
    ) {
      count++;
    }
  }
  return count;
}

function updateParticipant(
  participant: Participant,
  challenge: Challenge,
  completed: boolean,
  challenges: Challenge[],
  lineBonus: number,
): Participant {
  const completedIds = new Set(participant.completed_challenge_ids);
  if (completed) completedIds.add(challenge.challenge_id);
  else completedIds.delete(challenge.challenge_id);
  const completed_challenge_ids = [...completedIds];
  const completed_lines = countCompletedLines(
    challenges
      .filter((item) => completedIds.has(item.challenge_id))
      .map((item) => item.position),
  );
  const pointsByChallenge = new Map(
    challenges.map((item) => [item.challenge_id, item.points]),
  );
  return {
    ...participant,
    completed_challenge_ids,
    completed_lines,
    points:
      completed_challenge_ids.reduce(
        (sum, id) => sum + (pointsByChallenge.get(id) ?? 0),
        0,
      ) +
      completed_lines * lineBonus,
  };
}

function ChallengeEditor({
  challenge,
  onSaved,
  onError,
}: {
  challenge: Challenge;
  onSaved: () => void;
  onError: (message: string) => void;
}) {
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    try {
      await responseJson(
        await fetch("/api/nicelan/admin/challenges", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            challenge_id: challenge.challenge_id,
            position: Number(form.get("position")),
            description: form.get("description"),
            points: Number(form.get("points")),
          }),
        }),
      );
      onSaved();
    } catch (error) {
      onError(
        error instanceof Error
          ? error.message
          : "Impossible d'enregistrer ce défi.",
      );
    }
  }

  return (
    <form
      onSubmit={save}
      className="grid grid-cols-[4rem_minmax(0,1fr)_6rem_10rem_auto] items-center gap-3 border-b border-primary/40 py-3"
    >
      <span className="font-bold">
        Défi {String(challenge.challenge_id).padStart(2, "0")}
      </span>
      <input
        name="description"
        aria-label={`Description du défi ${challenge.challenge_id}`}
        defaultValue={challenge.description}
        required
        maxLength={300}
        className="min-w-0 border border-primary bg-background px-3 py-2"
      />
      <input
        name="points"
        aria-label={`Points du défi ${challenge.challenge_id}`}
        title="Points du défi"
        type="number"
        min={0}
        step={1}
        defaultValue={challenge.points}
        required
        className="border border-primary bg-background px-3 py-2"
      />
      <select
        name="position"
        aria-label={`Position du défi ${challenge.challenge_id}`}
        title="Position dans la grille"
        defaultValue={challenge.position}
        required
        className="border border-primary bg-background px-3 py-2"
      >
        {Array.from({ length: 5 }, (_, row) =>
          Array.from({ length: 5 }, (_, col) => {
            const position = (row + 1) * 10 + col + 1;
            return (
              <option key={position} value={position}>
                Ligne {row + 1}, colonne {col + 1} ({position})
              </option>
            );
          }),
        )}
      </select>
      <button
        type="submit"
        className="button-feedback border border-primary px-3 py-2 font-bold"
      >
        Enregistrer
      </button>
    </form>
  );
}

export default function BingoAdmin() {
  const [overview, setOverview] = useState<Overview | null>(null);
  const [search, setSearch] = useState("");
  const [lineBonus, setLineBonus] = useState("5");
  const [error, setError] = useState("");
  const [busyCells, setBusyCells] = useState<Set<string>>(new Set());
  const [savingBonus, setSavingBonus] = useState(false);

  async function loadOverview() {
    const result = await responseJson<Overview>(
      await fetch("/api/nicelan/admin/bingo", { cache: "no-store" }),
    );
    setOverview(result);
    setLineBonus(String(result.line_bonus));
  }

  useEffect(() => {
    loadOverview().catch((reason: unknown) =>
      setError(
        reason instanceof Error
          ? reason.message
          : "Impossible de charger les cartes bingo.",
      ),
    );
  }, []);

  async function saveLineBonus(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const value = Number(lineBonus);
    setError("");
    setSavingBonus(true);
    try {
      await responseJson(
        await fetch("/api/nicelan/admin/settings", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ line_bonus: value }),
        }),
      );
      await loadOverview();
    } catch (reason) {
      setError(
        reason instanceof Error
          ? reason.message
          : "Impossible d'enregistrer le bonus.",
      );
    } finally {
      setSavingBonus(false);
    }
  }

  async function toggleChallenge(
    participant: Participant,
    challenge: Challenge,
    completed: boolean,
  ) {
    if (!overview) return;
    const key = `${participant.id}:${challenge.challenge_id}`;
    setBusyCells((current) => new Set(current).add(key));
    setError("");
    setOverview((current) =>
      current
        ? {
            ...current,
            participants: current.participants.map((item) =>
              item.id === participant.id
                ? updateParticipant(
                    item,
                    challenge,
                    completed,
                    current.challenges,
                    current.line_bonus,
                  )
                : item,
            ),
          }
        : current,
    );
    try {
      await responseJson(
        await fetch("/api/nicelan/admin/bingo", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            participant_id: participant.id,
            challenge_id: challenge.challenge_id,
            completed,
          }),
        }),
      );
    } catch (reason) {
      setOverview((current) =>
        current
          ? {
              ...current,
              participants: current.participants.map((item) =>
                item.id === participant.id
                  ? updateParticipant(
                      item,
                      challenge,
                      !completed,
                      current.challenges,
                      current.line_bonus,
                    )
                  : item,
              ),
            }
          : current,
      );
      setError(
        reason instanceof Error
          ? reason.message
          : "Impossible de modifier cette case.",
      );
    } finally {
      setBusyCells((current) => {
        const next = new Set(current);
        next.delete(key);
        return next;
      });
    }
  }

  const visibleParticipants =
    overview?.participants.filter((participant) =>
      participant.username
        .toLocaleLowerCase()
        .includes(search.trim().toLocaleLowerCase()),
    ) ?? [];
  const challengesById = [...(overview?.challenges ?? [])].sort(
    (a, b) => a.challenge_id - b.challenge_id,
  );
  const challengeCompletionCounts = new Map<number, number>();
  for (const participant of overview?.participants ?? []) {
    for (const challengeId of participant.completed_challenge_ids) {
      challengeCompletionCounts.set(
        challengeId,
        (challengeCompletionCounts.get(challengeId) ?? 0) + 1,
      );
    }
  }
  const totalParticipants = overview?.participants.length ?? 0;

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-6 overflow-y-auto p-4">
      <section>
        <h3 className="mb-3 text-2xl font-bold">Bonus de bingo</h3>
        <form
          onSubmit={saveLineBonus}
          className="flex flex-wrap items-end gap-3"
        >
          <label className="flex flex-col gap-1">
            <span>Points par ligne ou colonne complète</span>
            <input
              type="number"
              min={0}
              step={1}
              value={lineBonus}
              onChange={(event) => setLineBonus(event.target.value)}
              required
              className="w-36 border border-primary bg-background px-3 py-2"
            />
          </label>
          <button
            type="submit"
            disabled={savingBonus}
            className="button-feedback border border-primary px-4 py-2 font-bold disabled:opacity-50"
          >
            Enregistrer le bonus
          </button>
        </form>
      </section>

      <section>
        <h3 className="mb-3 text-2xl font-bold">Cartes des participants</h3>
        <div
          className="mb-5 grid max-w-3xl grid-cols-5 gap-1.5"
          aria-label="Disposition des défis dans la grille"
        >
          {Array.from({ length: 5 }, (_, row) =>
            Array.from({ length: 5 }, (_, col) => {
              const position = (row + 1) * 10 + col + 1;
              const challenge = overview?.challenges.find(
                (item) => item.position === position,
              );
              return (
                <div
                  key={position}
                  className="min-h-20 min-w-0 border border-primary p-1.5"
                  aria-label={
                    challenge
                      ? `${position}: défi ${challenge.challenge_id}, ${challenge.description}`
                      : `${position}: défi absent`
                  }
                >
                  <div className="flex items-center justify-between gap-1">
                    <span className="text-xs">{position}</span>
                    <span className="text-sm font-bold">
                      {challenge ? `#${challenge.challenge_id}` : "-"}
                    </span>
                  </div>
                  <p className="mt-1 break-words text-xs">
                    {challenge?.description ?? "Défi absent"}
                  </p>
                </div>
              );
            }),
          )}
        </div>
        <div className="mb-3 flex flex-wrap items-center gap-3">
          <input
            type="search"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Filtrer par pseudo ICeLAN"
            aria-label="Filtrer les participants par pseudo ICeLAN"
            className="w-full max-w-sm border border-primary bg-background px-3 py-2"
          />
          <span>{visibleParticipants.length} participant·e·s</span>
        </div>
        <div className="w-full min-w-0 overflow-x-auto overscroll-x-contain border border-primary shadow-(--shadow-3d-primary)">
          <table className="w-max min-w-full border-collapse text-center text-sm">
            <thead className="sticky top-0 z-10 bg-background">
              <tr>
                <th className="sticky left-0 z-20 min-w-48 border-b border-primary bg-background px-3 py-3 text-left">
                  Participant
                </th>
                {challengesById.map((challenge) => (
                  <th
                    key={challenge.challenge_id}
                    title={`Défi ${String(challenge.challenge_id).padStart(2, "0")} · case ${challenge.position} · ${challenge.description}`}
                    aria-label={`Défi ${String(challenge.challenge_id).padStart(2, "0")}, coordonnée ${challenge.position}. ${challenge.description}`}
                    className="min-w-9 border-b border-primary px-1 py-3"
                  >
                    #{String(challenge.challenge_id).padStart(2, "0")}
                  </th>
                ))}
                <th className="min-w-20 border-b border-primary px-3 py-3">
                  Points
                </th>
              </tr>
              <tr className="text-xs">
                <th
                  scope="row"
                  className="sticky left-0 z-20 border-b border-primary bg-background px-3 py-2 text-left"
                >
                  Validé / total
                </th>
                {challengesById.map((challenge) => {
                  const completedCount =
                    challengeCompletionCounts.get(challenge.challenge_id) ?? 0;
                  return (
                    <th
                      key={challenge.challenge_id}
                      scope="col"
                      title={`${completedCount} participant·e·s sur ${totalParticipants} ont validé ce défi`}
                      aria-label={`Défi ${String(challenge.challenge_id).padStart(2, "0")} : ${completedCount} participant·e·s sur ${totalParticipants}`}
                      className="whitespace-nowrap border-b border-primary px-1 py-2"
                    >
                      {completedCount}/{totalParticipants}
                    </th>
                  );
                })}
                <th
                  scope="col"
                  aria-label="Aucun total pour cette colonne"
                  className="border-b border-primary px-3 py-2"
                >
                  -
                </th>
              </tr>
            </thead>
            <tbody>
              {visibleParticipants.map((participant) => {
                const completedIds = new Set(
                  participant.completed_challenge_ids,
                );
                return (
                  <tr key={participant.id}>
                    <th
                      scope="row"
                      className="sticky left-0 z-[5] whitespace-nowrap border-b border-primary/40 bg-background px-3 py-2 text-left"
                    >
                      {participant.username}
                    </th>
                    {challengesById.map((challenge) => {
                      const key = `${participant.id}:${challenge.challenge_id}`;
                      return (
                        <td
                          key={challenge.challenge_id}
                          className="border-b border-primary/40 px-1 py-1"
                        >
                          <label className="relative inline-flex size-4 cursor-pointer align-middle">
                            <input
                              type="checkbox"
                              checked={completedIds.has(challenge.challenge_id)}
                              disabled={busyCells.has(key)}
                              aria-label={`${participant.username} · ${challenge.position}. ${challenge.description}`}
                              onChange={(event) =>
                                toggleChallenge(
                                  participant,
                                  challenge,
                                  event.target.checked,
                                )
                              }
                              className="peer absolute inset-0 z-10 m-0 size-full cursor-pointer opacity-0"
                            />
                            <span className="pointer-events-none grid size-full shrink-0 place-items-center rounded-none border border-primary bg-background shadow-[2px_2px_0_var(--color-primary)] peer-checked:bg-primary peer-focus-visible:outline peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-primary peer-disabled:opacity-40">
                              <svg
                                aria-hidden="true"
                                viewBox="0 0 16 16"
                                className={`size-3 ${completedIds.has(challenge.challenge_id) ? "" : "invisible"}`}
                              >
                                <path
                                  d="M4 4l8 8M12 4l-8 8"
                                  fill="none"
                                  stroke="var(--color-background)"
                                  strokeWidth="2"
                                  strokeLinecap="square"
                                />
                              </svg>
                            </span>
                          </label>
                        </td>
                      );
                    })}
                    <td className="border-b border-primary/40 px-3 py-2 font-bold">
                      {participant.points}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      <details>
        <summary className="cursor-pointer text-xl font-bold">
          Modifier les 25 défis
        </summary>
        <div className="mt-3 max-w-4xl">
          <div className="grid grid-cols-[4rem_minmax(0,1fr)_6rem_10rem_auto] gap-3 border-b border-primary px-0 py-2 text-sm font-bold">
            <span>Défi</span>
            <span>Description</span>
            <span>Points</span>
            <span>Position</span>
            <span>Action</span>
          </div>
          {[...(overview?.challenges ?? [])]
            .sort((a, b) => a.challenge_id - b.challenge_id)
            .map((challenge) => (
              <ChallengeEditor
                key={`${challenge.challenge_id}-${challenge.points}-${challenge.description}`}
                challenge={challenge}
                onSaved={() =>
                  loadOverview().catch((reason: unknown) =>
                    setError(
                      reason instanceof Error
                        ? reason.message
                        : "Impossible de recharger les défis.",
                    ),
                  )
                }
                onError={setError}
              />
            ))}
        </div>
      </details>

      {error && (
        <p role="alert" className="border border-secondary p-3">
          {error}
        </p>
      )}
    </div>
  );
}
