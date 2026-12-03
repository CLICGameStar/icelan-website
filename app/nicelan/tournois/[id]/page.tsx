import FfaAdminScores from "@/app/nicelan/_components/FfaAdminScores";
import ManualRankingAdmin from "@/app/nicelan/_components/ManualRankingAdmin";
import Bracket from "@/app/nicelan/_components/Bracket";
import Standings from "@/app/nicelan/_components/Standings";
import { getManualRanking } from "@/database/manual";
import { getTournamentOverview, type TournamentOverview } from "@/database/overview";
import { getAdminSession } from "@/lib/nicelan-admin-auth";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";

export const dynamic = "force-dynamic";

const STATE_LABEL = {
    opened: "Inscriptions ouvertes",
    started: "En cours",
    finished: "Terminé",
} as const;

async function load(id: string): Promise<TournamentOverview> {
    const n = Number(id);
    if (!Number.isInteger(n)) notFound();
    try {
        return await getTournamentOverview(n);
    } catch {
        notFound();
    }
}

export default async function TournoiPage({ params }: { params: Promise<{ id: string }> }) {
    const { tournament, stages, registered, qualifiers, finalRanking } = await load((await params).id);

    if (stages[0]?.stage.type === "speedrun") redirect("/nicelan/speedruns");
    const isAdmin = (await getAdminSession()) !== null;
    const manualStage = stages.find(({ stage }) => stage.type === "manual");
    const manualRanking =
        isAdmin && manualStage && manualStage.stage.state !== "pending"
            ? await getManualRanking(tournament.id)
            : null;
    return (
        <>
            <div className="col-start-4 -col-end-1 self-end">
                <h2 className="capitalize">
                    {tournament.name} <span className="text-xl font-normal">· {STATE_LABEL[tournament.state]}</span>
                </h2>
            </div>
            <div className="col-start-4 -col-end-1 row-start-2 -row-end-1 overflow-auto min-h-0 flex flex-col gap-(--gap) p-(--gap-s)">
                {/* The final ranking only exists once an admin ended the tournament. */}
                {finalRanking && (
                    <div className="outline outline-primary shadow-(--shadow-3d-primary) p-(--gap-s)">
                        <p className="text-3xl font-bold mb-(--gap-s)">Classement final</p>
                        <ol className="text-2xl">
                            {finalRanking.map((r) => (
                                <li key={r.team_id}>
                                    {r.rank + 1}. {r.label}
                                </li>
                            ))}
                        </ol>
                    </div>
                )}

                {stages.length === 0 && (
                    <section className="outline outline-primary shadow-(--shadow-3d-primary) p-(--gap-s)">
                        <p className="text-2xl mb-(--gap-s)">
                            {registered.length} {tournament.team_size > 1 ? "équipes inscrites" : "inscrit·e·s"}
                        </p>
                        <ul className="text-xl space-y-1">
                            {registered.map((t) => (
                                <li key={t.label}>
                                    {t.label}
                                    {!t.confirmed && " (pas encore confirmé·e)"}
                                </li>
                            ))}
                        </ul>
                    </section>
                )}

                {stages.map(({ stage, bracket, standings, standingsByGroup, scores }) => (
                    <div key={stage.id} className="flex flex-col gap-(--gap)">
                        {stages.length > 1 && <p className="text-3xl font-bold mb-(--gap-s)">{stage.name}</p>}
                        {stage.state === "pending" && (
                            <p className="outline outline-primary shadow-(--shadow-3d-primary) p-(--gap-s) text-xl">
                                {stage.type === "free_for_all"
                                    ? "Cette phase FFA est en attente de lancement."
                                    : `Générée à la fin de la poule${qualifiers
                                        ? ` (les ${qualifiers} meilleures équipes de chaque poule se qualifient)`
                                        : ""}.`}
                            </p>
                        )}
                        {standings && (
                            <section className="outline outline-primary shadow-(--shadow-3d-primary) p-(--gap-s)">
                                <Standings rows={standings} />
                            </section>
                        )}
                        {standingsByGroup?.map((group) => (
                            <section
                                key={group.group_id}
                                className="outline outline-primary shadow-(--shadow-3d-primary) p-(--gap-s)"
                            >
                                <h3 className="text-2xl mb-2">Poule {group.group_id}</h3>
                                <Standings rows={group.rows} />
                            </section>
                        ))}
                        {bracket && (
                            <section className="outline outline-primary shadow-(--shadow-3d-primary) p-(--gap-s)">
                                <Bracket bracket={bracket} />
                            </section>
                        )}
                        {scores && (
                            Array.from(new Set(scores.map((s) => s.group_id))).map((groupId) => {
                                const groupScores = scores.filter((s) => s.group_id === groupId);
                                const matchCount = groupScores[0]?.match_scores.length ?? 0;
                                return (
                                    <section
                                        key={groupId}
                                        className="outline outline-primary shadow-(--shadow-3d-primary) p-(--gap-s)"
                                    >
                                        <h3 className="text-2xl mb-2">
                                            {groupId > 0 ? `Lobby ${groupId}` : "Classement FFA"}
                                        </h3>
                                        {isAdmin ? (
                                            <FfaAdminScores
                                                tournamentId={tournament.id}
                                                lobbyId={groupId}
                                                entries={groupScores}
                                            />
                                        ) : (
                                            <div className="overflow-x-auto">
                                                <table className="w-full min-w-max text-left text-xl">
                                                    <thead>
                                                        <tr className="border-b-2 border-primary">
                                                            <th scope="col" className="py-2 pr-6">Équipe</th>
                                                            {Array.from({ length: matchCount }, (_, index) => (
                                                                <th scope="col" key={index} className="px-4 py-2 text-right">
                                                                    Match {index + 1}
                                                                </th>
                                                            ))}
                                                            <th scope="col" className="py-2 pl-4 text-right">Total</th>
                                                        </tr>
                                                    </thead>
                                                    <tbody>
                                                        {groupScores.map((s) => (
                                                            <tr key={s.team_id} className="border-b border-primary/30">
                                                                <th scope="row" className="py-2 pr-6 text-left font-normal">
                                                                    {s.placement ?? "-"}. {s.label}
                                                                    <div className="text-sm opacity-70">
                                                                        {s.rounds_played}/{s.rounds_total} matchs
                                                                    </div>
                                                                </th>
                                                                {s.match_scores.map((score, index) => (
                                                                    <td key={index} className="px-4 py-2 text-right">
                                                                        {score ?? "…"}
                                                                    </td>
                                                                ))}
                                                                <td className="py-2 pl-4 text-right font-bold">
                                                                    {s.score ?? "…"}
                                                                </td>
                                                            </tr>
                                                        ))}
                                                    </tbody>
                                                </table>
                                            </div>
                                        )}
                                    </section>
                                );
                            })
                        )}
                        {stage.type === "manual" && stage.state !== "pending" && (
                            isAdmin && manualRanking ? (
                                <ManualRankingAdmin
                                    tournamentId={tournament.id}
                                    initialEntries={manualRanking}
                                />
                            ) : !finalRanking ? (
                                <p className="outline outline-primary shadow-(--shadow-3d-primary) p-(--gap-s) text-2xl">
                                    Le classement sera annoncé à la fin du tournoi.
                                </p>
                            ) : null
                        )}
                    </div>
                ))}

                <Link
                    href="/nicelan/tournois"
                    className="inline-block text-sm opacity-70 hover:opacity-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary"
                >
                    ← Retour
                </Link>
            </div>
        </>
    );
}
