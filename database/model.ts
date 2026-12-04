export interface DBParticipant {
  id: number;
  first_name: string;
  family_name: string;
  username: string;
  discord_username: string;
  discord_id: string;
  is_staff: 0 | 1;
  is_donator: 0 | 1;
  points: number;
}

export type TournamentState = "opened" | "started" | "finished";
export interface DBTournament {
  id: number;
  name: string;
  role_id: string;
  team_size: number;
  state: TournamentState;
  starts_at: string | null;
  ends_at: string | null;
}

export interface DBTeam {
  id: number;
  name: string;
  creator: number;
  tournament_id: number;
  rank: number | null;
  confirmed: 0 | 1;
}

export interface DBEnrollment {
  participant_id: number;
  team_id: number;
  tournament_id: number;
}

export type StageType =
  | "single_elim"
  | "double_elim"
  | "round_robin"
  | "free_for_all"
  | "speedrun"
  | "manual";
export type StageState = "pending" | "running" | "finished";
export interface DBStage {
  id: number;
  tournament_id: number;
  position: number;
  name: string;
  type: StageType;
  state: StageState;
  settings: string;
}

export interface DBStageAdvancement {
  from_stage_id: number;
  to_stage_id: number;
  rank_from: number;
  rank_to: number;
}

export interface DBStageRanking {
  stage_id: number;
  team_id: number;
  rank: number;
}

export type BracketType =
  | "main"
  | "winners"
  | "losers"
  | "grand_final"
  | "third_place";
export interface DBMatch {
  id: number;
  stage_id: number;
  round: number;
  group_id: number;
  bracket: BracketType;
}

export interface DBMatchSlot {
  match_id: number;
  slot: number;
  team_id: number | null;
  is_bye: 0 | 1;
  placement: number | null;
  score: number | null;
}

export interface DBMatchAdvancement {
  from_match_id: number;
  placement: number;
  to_match_id: number;
  to_slot: number;
}

export interface DBRankingPoints {
  number_of_teams: number;
  rank: number;
  points: number;
}

export interface DBBonusPoints {
  id: number;
  participant_id: number;
  points: number;
  justification: string;
}
