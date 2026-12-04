import SpeedrunTimesAdmin from "@/app/nicelan/_components/SpeedrunTimesAdmin";
import { getParticipants } from "@/database/participants";
import { getSpeedrunMapCount, getSpeedrunResults, getSpeedruns } from "@/database/speedrun";
import { formatTime } from "@/database/time";
import { getAdminSession } from "@/lib/nicelan-admin-auth";
import Link from "next/link";
import { notFound } from "next/navigation";

export const dynamic = "force-dynamic";

export default async function SpeedrunPage({ params }: { params: Promise<{ id: string }> }) {
    const id = Number((await params).id);
    if (!Number.isInteger(id)) notFound();

    const speedrun = (await getSpeedruns()).find((item) => item.id === id);
    if (!speedrun) notFound();
    const [results, mapCount, session] = await Promise.all([
        getSpeedrunResults(speedrun.id),
        getSpeedrunMapCount(speedrun.id),
        getAdminSession(),
    ]);
    const isAdmin = session !== null;
    const participants = isAdmin
        ? (await getParticipants())
            .map(({ id, username }) => ({ id, username }))
        : [];

    return (
        <>
            <div className="col-start-4 -col-end-1 self-end">
                <h2 className="capitalize">{speedrun.name}</h2>
            </div>
            <div className="col-start-4 -col-end-1 row-start-2 -row-end-1 h-full min-h-0 overflow-auto p-(--gap-s)">
                <div className="flex flex-col gap-(--gap)">
                    <p>
                        {speedrun.state === "finished" ? "Terminé" : "En cours"} ·{" "}
                        {speedrun.team_size === 1 ? "solo" : `équipes de ${speedrun.team_size}`}
                        {mapCount > 1 ? ` · ${mapCount} cartes` : ""}
                    </p>
                    {isAdmin && (
                        <SpeedrunTimesAdmin
                            tournamentId={speedrun.id}
                            teamSize={speedrun.team_size}
                            mapCount={mapCount}
                            entries={results}
                            participants={participants}
                        />
                    )}
                    {results.length === 0 ? (
                        <p className="text-2xl">Aucun temps pour le moment.</p>
                    ) : (
                        <div className="overflow-x-auto">
                            <table className="w-full min-w-max text-left text-xl">
                                <thead>
                                    <tr className="border-b-2 border-primary">
                                        <th scope="col" className="py-2 pr-6">Participant·e / équipe</th>
                                        {Array.from({ length: mapCount }, (_, index) => (
                                            <th scope="col" key={index} className="px-4 py-2 text-right">
                                                Carte {index + 1}
                                            </th>
                                        ))}
                                        <th scope="col" className="py-2 pl-4 text-right">Total</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {results.map((result) => (
                                        <tr key={result.team_id} className="border-b border-primary/30">
                                            <th scope="row" className="py-2 pr-6 text-left font-normal">
                                                {result.placement ?? "—"}. {result.label}
                                                {mapCount > 1 && (
                                                    <div className="text-sm opacity-70">
                                                        {result.maps_completed}/{result.map_count} cartes
                                                    </div>
                                                )}
                                            </th>
                                            {result.map_times.map((time, index) => (
                                                <td key={index} className="px-4 py-2 text-right">
                                                    {time === null ? "…" : formatTime(time)}
                                                </td>
                                            ))}
                                            <td className="py-2 pl-4 text-right font-bold">
                                                {formatTime(result.time)}
                                            </td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                    )}
                    <Link
                        href="/nicelan/speedruns"
                        className="inline-block text-sm opacity-70 hover:opacity-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary"
                    >
                        ← Retour aux speedruns
                    </Link>
                </div>
            </div>
        </>
    );
}
