import { throwError } from "@/discord/error";
import { Team } from "./database/teams";
import { createTournament, getTournamentParticipants } from "./database/tournaments";

/**
 * Competition hierarchy:
 * 
 * Competition: id, name, role, ranking, stage, currentStage, teams
 * 
 * Stage = Speedrun | Tournament | Manual
 * 
 * Tournament: team_size, match_size, matches, rounds
 * 
 * RR implements Tournament: match_per_round
 * SingleElim implements Tournaments: 
 * DoubleElim implements Tournaments: 
 * 
 * Manual: TODO
 * 
 * Speedrun: TODO
 * 
 * Match: id, opponents, scores, nextMatches
 */

export type TournamentState = "opened" | "started" | "finished";
export type Stage = Speedrun | Tournament | Manual
export type CompetitionType = "roundrobin" | "single_elim" | "double_elim" | "manual" | "hybrid_rr_single" | "speedrun"

export class Competition {
    id: number;
    name: string;
    roleID: string;
    state: TournamentState = "opened";
    teams: Team[];
    stage: Stage[];
    currentStage: number;
    ranking: number[];

    constructor(
        name: string,
        roleID: string,
        stage: Stage[],
        id: number,
        state: TournamentState,
        teams: Team[],
        currentStage: number,
        ranking: number[]
    ) {
        this.name = name;
        this.roleID = roleID;
        this.stage = stage;
        this.id = id;
        this.state = state;
        this.teams = teams;
        this.currentStage = currentStage;
        this.ranking = ranking;
    }

    static init(name: string, roleID: string, stage: Stage[]): Competition {
        return new this(name, roleID, stage, -1, "opened", [], 0, []);
    }

    async startCompetition() {
        if (this.id == -1) throwError({type: "invalid_data", source: "database", message: "Invalid competition ID"});

        const teams = await getTournamentParticipants(this.id);
    }
}

export interface Tournament {
    team_size: number;
    teams: Team[];
    match_size: number;
    rounds?: number;
    matches: Match[];

    generateMatches(): void;
}

class RoundRobin implements Tournament {
    team_size: number = 1;
    teams: Team[] = [];
    match_size: number = 2;
    rounds?: number;
    matches: Match[] = [];

    ranking: number[] = [];

    generateMatches() {throwError({type: "not_implemented"})}
}

class SingleElim implements Tournament {
    team_size: number;
    teams: Team[] = [];
    match_size: number;
    rounds: number;
    matches: Match[];

    constructor() {throwError({type: "not_implemented"})}

    generateMatches() {throwError({type: "not_implemented"})}
}

class DoubleElim implements Tournament {
    team_size: number;
    teams: Team[] = [];
    match_size: number;
    rounds: number;
    matches: Match[];

    constructor() {throwError({type: "not_implemented"})}

    generateMatches() {throwError({type: "not_implemented"})}
}

export type Match = {
    id: number;
    opponents: MatchOpponent[];
}

type MatchOpponent = {
    id: number;
    score: number;
    nextMatchID: number;
}

class Manual {

    constructor() {throwError({type: "not_implemented"})}
}

class Speedrun {

    constructor() {throwError({type: "not_implemented"})}
}

export async function createCompetition(name: string, roleID: string, type: CompetitionType): Promise<number> {
    let stages: Stage[];
    switch (type) {
        case "single_elim":
            stages = [new SingleElim()];
            break;
        case "double_elim":
            stages = [new DoubleElim()];
            break;
        case "roundrobin":
            stages = [new RoundRobin()];
            break;
        case "hybrid_rr_single":
            stages = [new RoundRobin(), new SingleElim()];
            break;
        case "speedrun":
            stages = [new Speedrun()];
            break;
        case "manual":
            stages = [new Manual()];
            break;
        default:
            throwError({type: "invalid_data", source: "user", message: `Invalid tournament type ${type}`});
    }

    return await createTournament(Competition.init(name, roleID, stages));
}