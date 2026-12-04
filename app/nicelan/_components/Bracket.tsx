import type { Bracket as BracketData, BracketMatch, BracketSection } from "@/database/brackets";

function roundName(section: BracketSection, round: number, type: string, groupCount: number): string {
    if (section.bracket === "third_place") return "Match pour la 3e place";
    if (type === "round_robin")
        return `${groupCount > 1 ? `Poule ${section.group_id} · ` : ""}Journée ${round + 1}`;
    const fromEnd = section.rounds.length - 1 - round;
    if (section.bracket === "grand_final") return "Grande finale";
    if (section.bracket === "losers") return `Losers · tour ${round + 1}`;
    const prefix = section.bracket === "winners" ? "Winners · " : "";
    if (fromEnd === 0) return `${prefix}Finale`;
    if (fromEnd === 1) return `${prefix}Demi-finales`;
    if (fromEnd === 2) return `${prefix}Quarts de finale`;
    return `${prefix}1/${2 ** fromEnd} de finale`;
}

function MatchBox({ match }: { match: BracketMatch }) {
    return (
        <div
            className={`outline outline-primary w-64 ${match.has_bye ? "opacity-40" : ""}`}
            style={match.playable ? { borderLeft: "6px solid var(--color-secondary)" } : undefined}
        >
            {match.slots.map((s) => (
                <div key={s.slot} className="flex justify-between gap-2 px-(--gap-s) py-1">
                    <span
                        className="truncate"
                        style={{
                            fontWeight: s.placement === 1 ? 800 : 400,
                            color: s.placement === 1 ? "var(--color-accent)" : undefined,
                            opacity: s.team_id === null && !s.is_bye ? 0.5 : 1,
                        }}
                    >
                        {s.is_bye ? "BYE" : (s.label ?? "À déterminer")}
                    </span>
                    {s.score !== null && <span className="font-bold">{s.score}</span>}
                </div>
            ))}
            <div className="px-(--gap-s) text-xs" style={{ color: "var(--color-text-500)" }}>
                Match #{match.id}
                {match.playable ? " · à jouer" : ""}
            </div>
        </div>
    );
}

/** Elimination brackets (one block per bracket: winners, losers, grand final) or round robin matchdays. */
export default function Bracket({ bracket }: { bracket: BracketData }) {
    return (
        <div className="flex flex-col gap-(--gap)">
            {bracket.sections.map((section, sectionIndex) => (
                <div
                    key={`${section.bracket}-${section.group_id}`}
                    className={`flex gap-(--gap) overflow-x-auto p-(--gap-s) ${
                        bracket.type === "double_elim" &&
                        sectionIndex > 0 &&
                        bracket.sections[sectionIndex - 1].bracket !== section.bracket
                            ? "border-t-2 border-primary"
                            : ""
                    }`}
                >
                    {section.rounds.map((round, r) => {
                        // Matches that can never be played (a bye on both sides) are not shown.
                        const shown = round.filter((m) => !m.slots.every((s) => s.is_bye));
                        if (shown.length === 0) return null;
                        return (
                            <div key={r} className="flex flex-col shrink-0">
                                <p className="font-bold text-xl mb-(--gap-s)">
                                    {roundName(section, r, bracket.type, bracket.group_count)}
                                </p>
                                <div className="flex flex-col justify-around grow gap-(--gap-s)">
                                    {shown.map((m) => (
                                        <MatchBox key={m.id} match={m} />
                                    ))}
                                </div>
                            </div>
                        );
                    })}
                </div>
            ))}
        </div>
    );
}
