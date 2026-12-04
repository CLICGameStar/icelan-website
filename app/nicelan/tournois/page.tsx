import { getTeamsFromTournamentId } from "@/database/teams";
import { getTournaments } from "@/database/tournaments";
import Link from "next/link";

export const dynamic = "force-dynamic";

const STATE_LABEL = {
    opened: "Inscriptions ouvertes",
    started: "En cours",
    finished: "Terminé",
} as const;

export default async function Tournois() {
    const tournaments = await getTournaments();
    const rows = await Promise.all(
        tournaments.map(async (t) => ({
            ...t,
            teams: (await getTeamsFromTournamentId(t.id)).length,
        })),
    );

    return (
        <>
            <div className="col-start-4 -col-end-1 self-end">
                <h2>Tournois</h2>
            </div>
            <div className="col-start-4 -col-end-1 row-start-2 -row-end-1 overflow-y-auto min-h-0 p-(--gap-s)">
                {rows.length === 0 && <p className="text-2xl">Aucun tournoi pour le moment.</p>}
                <div className="grid grid-cols-2 gap-(--gap) pb-(--gap)">
                    {rows.map((t) => (
                        <Link
                            key={t.id}
                            href={`/nicelan/tournois/${t.id}`}
                            className="outline outline-primary shadow-(--shadow-3d-primary) p-(--gap-s) block"
                        >
                            <p className="text-3xl font-bold capitalize">{t.name}</p>
                            <p>{STATE_LABEL[t.state]}</p>
                            <p>
                                {t.teams} {t.team_size > 1 ? "équipes" : "inscrit·e·s"}
                            </p>
                        </Link>
                    ))}
                </div>
            </div>
        </>
    );
}
