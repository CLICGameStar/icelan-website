import type { Standing } from "@/database/rankings";

export default function Standings({ rows }: { rows: (Standing & { label: string })[] }) {
    return (
        <table className="text-xl mb-(--gap) border-separate border-spacing-x-(--gap-s)">
            <thead>
                <tr className="text-left">
                    <th>#</th>
                    <th>Équipe</th>
                    <th>V</th>
                    <th>D</th>
                    <th>Diff.</th>
                </tr>
            </thead>
            <tbody>
                {rows.map((s) => (
                    <tr key={s.team_id}>
                        <td>{s.rank + 1}</td>
                        <td>{s.label}</td>
                        <td>{s.wins}</td>
                        <td>{s.losses}</td>
                        <td>{s.diff > 0 ? `+${s.diff}` : s.diff}</td>
                    </tr>
                ))}
            </tbody>
        </table>
    );
}
