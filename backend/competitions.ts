import { throwError } from "@/discord/error";
import { Team } from "./database/teams";
import { createTournament } from "./database/competitions";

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

export type CompetitionState = "opened" | "started" | "finished";
export type CompetitionType = "roundrobin" | "single_elim" | "double_elim" | "manual" | "hybrid_rr_single" | "speedrun"

export class Competition {
    id: number;
    name: string;
    roleID: string;
    state: CompetitionState = "opened";
    teams: Team[];
    stages: Stage[];
    currentStage: number;
    ranking: number[];

    constructor(
        id: number,
        name: string,
        roleID: string,
        stages: Stage[],
        state: CompetitionState,
        teams: Team[],
        currentStage: number,
        ranking: number[]
    ) {
        this.name = name;
        this.roleID = roleID;
        this.stages = stages;
        this.id = id;
        this.state = state;
        this.teams = teams;
        this.currentStage = currentStage;
        this.ranking = ranking;
    }

    static init(name: string, roleID: string, stages: Stage[]): Competition {
        return new this(-1, name, roleID, stages, "opened", [], 0, []);
    }

    async startCompetition() {
        if (this.id == -1) throwError({type: "invalid_data", source: "database", message: "Invalid competition ID"});

        //TODO const teams = 
    }
}

export interface Stage {
    id?: number;
    teams: Team[];
    ranking: number[];
}

export interface Tournament extends Stage {
    team_size: number;
    match_size?: number;
    rounds?: number;
    matches: Match[];

    generateMatches(): void;
}

export class RoundRobin implements Tournament {
    id?: number;
    team_size: number = 1;
    teams: Team[];
    match_size?: number;
    rounds?: number;
    matches: Match[] = [];
    ranking: number[];

    constructor(
        team_size: number,
        id?: number,
        rounds?: number,
        match_size?: number,
        matches?: Match[],
        teams?: Team[],
        ranking?: number[]
    ) {
        this.id = id;
        this.team_size = team_size;
        this.teams = teams ?? [];
        this.match_size = match_size;
        this.rounds = rounds;
        this.matches = matches ?? [];
        this.ranking = ranking ?? [];
    }

    static initWithoutID(team_size?: number): RoundRobin {
        return new this(team_size ?? 1);
    }

    generateMatches() {throwError({type: "not_implemented"})}
}

export class SingleElim implements Tournament {
    id?: number;
    team_size: number;
    teams: Team[];
    match_size?: number;
    rounds: number;
    matches: Match[];
    ranking: number[];

    constructor() {throwError({type: "not_implemented"})}

    generateMatches() {throwError({type: "not_implemented"})}
}

export class DoubleElim implements Tournament {
    id?: number;
    team_size: number;
    teams: Team[];
    match_size?: number;
    rounds: number;
    matches: Match[];
    ranking: number[];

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

export class Manual implements Stage {
    id?: number;
    teams: Team[];
    ranking: number[];

    constructor() {throwError({type: "not_implemented"})}
}

export class Speedrun implements Stage {
    id?: number;
    teams: Team[];
    ranking: number[];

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
            stages = [RoundRobin.initWithoutID()];
            break;
        case "hybrid_rr_single":
            stages = [RoundRobin.initWithoutID(), new SingleElim()];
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