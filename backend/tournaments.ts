import { throwError } from "@/discord/error";
import { Team } from "./database/teams";

export type TournamentState = "opened" | "started" | "finished";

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

export interface Competition {
  id: number;
  name: string;
  roleID: string;
  state: TournamentState;
  teams: Team[];
  stage: Stage[];
  currentStage: number;
  ranking: number[];
}

type Stage = Speedrun | Tournament | Manual

interface Tournament extends Competition {
  team_size: number;
  match_size: number;
  rounds: number;
  matches: Match[];
}

class RoundRobin implements Tournament {

}

class SingleElim implements Tournament {
  

  constructor() {throwError({type: "not_implemented"})}
}

type Match = {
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