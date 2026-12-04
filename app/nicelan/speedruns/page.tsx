import { getSpeedrunMapCount, getSpeedrunResults, getSpeedruns } from "@/database/speedrun";
import { formatTime } from "@/database/time";
import Link from "next/link";

export const dynamic = "force-dynamic";

export default async function Speedruns() {
    const speedruns = await getSpeedruns();
    const data = await Promise.all(
        speedruns.map(async (s) => {
            const [results, mapCount] = await Promise.all([
                getSpeedrunResults(s.id),
                getSpeedrunMapCount(s.id),
            ]);
            return { speedrun: s, results, mapCount };
        }),
    );

    return (
        <>
            <div className="col-start-4 -col-end-1 self-end">
                <h2>Speedruns</h2>
            </div>
            <div className="col-start-4 -col-end-1 row-start-2 -row-end-1 overflow-y-auto min-h-0 p-(--gap-s)">
                {data.length === 0 && <p className="text-2xl">Aucun speedrun pour le moment.</p>}
                <div className="grid grid-cols-2 gap-(--gap) pb-(--gap) items-start">
                    {data.map(({ speedrun, results, mapCount }) => (
                        <Link
                            key={speedrun.id}
                            href={`/nicelan/speedruns/${speedrun.id}`}
                            className="block outline outline-primary shadow-(--shadow-3d-primary) p-(--gap-s)"
                        >
                            <p className="text-3xl font-bold capitalize">{speedrun.name}</p>
                            <p className="mb-(--gap-s)">
                                {speedrun.state === "finished" ? "Terminé" : "En cours"} ·{" "}
                                {speedrun.team_size === 1 ? "solo" : `équipes de ${speedrun.team_size}`}
                                {mapCount > 1 ? ` · ${mapCount} cartes` : ""}
                            </p>
                            {results.length === 0 ? (
                                <p>Aucun temps pour le moment.</p>
                            ) : (
                                <ol className="text-xl">
                                    {results.filter((result) => result.placement === null || result.placement <= 3).map((r) => (
                                        <li key={r.team_id} className="flex justify-between gap-2">
                                            <span>
                                                {r.placement ?? "—"}. {r.label}
                                            </span>
                                            <span className="font-bold">
                                                {formatTime(r.time)}
                                                {r.map_count > 1 ? ` (${r.maps_completed}/${r.map_count})` : ""}
                                            </span>
                                        </li>
                                    ))}
                                </ol>
                            )}
                            <p className="mt-(--gap-s) text-sm opacity-70">Voir le classement complet →</p>
                        </Link>
                    ))}
                </div>
            </div>
        </>
    );
}
