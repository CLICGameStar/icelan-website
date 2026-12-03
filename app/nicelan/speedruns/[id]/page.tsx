import { getSpeedrunResults, getSpeedruns } from "@/database/speedrun";
import { formatTime } from "@/database/time";
import Link from "next/link";
import { notFound } from "next/navigation";

export const dynamic = "force-dynamic";

export default async function SpeedrunPage({ params }: { params: Promise<{ id: string }> }) {
    const id = Number((await params).id);
    if (!Number.isInteger(id)) notFound();

    const speedrun = (await getSpeedruns()).find((item) => item.id === id);
    if (!speedrun) notFound();
    const results = await getSpeedrunResults(speedrun.id);

    return (
        <>
            <div className="col-start-4 -col-end-1 self-end">
                <h2 className="capitalize">{speedrun.name}</h2>
            </div>
            <div className="col-start-4 -col-end-1 row-start-2 -row-end-1 flex min-h-0 flex-col gap-(--gap) overflow-y-auto p-(--gap-s)">
                <p>
                    {speedrun.state === "finished" ? "Terminé" : "En cours"} ·{" "}
                    {speedrun.team_size === 1 ? "solo" : `équipes de ${speedrun.team_size}`}
                </p>
                {results.length === 0 ? (
                    <p className="text-2xl">Aucun temps pour le moment.</p>
                ) : (
                    <ol className="max-w-3xl text-xl">
                        {results.map((result) => (
                            <li
                                key={result.team_id}
                                className="flex justify-between gap-4 border-b border-primary/40 py-2"
                            >
                                <span>
                                    {result.placement}. {result.label}
                                </span>
                                <span className="shrink-0 font-bold">{formatTime(result.time)}</span>
                            </li>
                        ))}
                    </ol>
                )}
                <Link
                    href="/nicelan/speedruns"
                    className="inline-block text-sm opacity-70 hover:opacity-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary"
                >
                    ← Retour aux speedruns
                </Link>
            </div>
        </>
    );
}
