import { getLeaderboard } from "@/database/points";

export const dynamic = "force-dynamic";

export default async function Nicelan() {
    const leaderboard = await getLeaderboard();
    return (
        <>
            <div className="col-start-4 -col-end-1 self-end">
                <h2>Classement</h2>
            </div>
            <div className="col-start-4 -col-end-1 row-start-2 -row-end-1 grid grid-cols-subgrid grid-rows-subgrid min-h-0">
                <div className="col-start-1 -col-end-1 row-start-1 row-span-2 grid grid-cols-3 grid-rows-subgrid gap-(--gap)">
                    {leaderboard.slice(0, 3).map((p, i) => (
                        <div
                            key={p.participant_id}
                            className="row-start-1 -row-end-1 min-w-0 outline outline-primary shadow-(--shadow-3d-primary) font-bold grid grid-rows-subgrid items-end"
                        >
                            <p className="min-w-0 text-xl pl-(--gap-s) text-nowrap overflow-hidden">
                                Place N°{i + 1}
                            </p>
                            <div className="min-w-0 overflow-hidden">
                                <p className="inline-block text-7xl animate-(--marquee) pb-(--gap-s) pl-[100%]">
                                    {p.username}
                                </p>
                            </div>
                        </div>
                    ))}
                </div>
                <div className="outline outline-primary shadow-(--shadow-3d-primary) col-start-1 -col-end-1 -row-start-6 -row-end-1 flex flex-col overflow-y-auto pl-(--gap-s) pr-(--gap-s)">
                    {leaderboard.slice(3).map((p, i) => (
                        <p key={p.participant_id} className="grid grid-cols-[3ch_minmax(0,1fr)] gap-3 text-3xl">
                            <span className="text-right tabular-nums">{i + 4}.</span>
                            <span>{p.username}</span>
                        </p>
                    ))}
                </div>
            </div>
        </>
    );
}
