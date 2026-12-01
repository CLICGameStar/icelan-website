PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS participants (
    id                  INTEGER PRIMARY KEY,
    first_name          TEXT NOT NULL,
    family_name         TEXT NOT NULL,
    username            TEXT UNIQUE NOT NULL,
    discord_username    TEXT NOT NULL,
    discord_id          TEXT UNIQUE NOT NULL,
    is_staff            INTEGER NOT NULL DEFAULT 0 CHECK (is_staff IN (0, 1)),
    is_donator          INTEGER NOT NULL DEFAULT 0 CHECK (is_donator IN (0, 1)),
    points              INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS tournaments (
    id          INTEGER PRIMARY KEY,
    name        TEXT UNIQUE NOT NULL,
    role_id     TEXT UNIQUE NOT NULL,
    team_size   INTEGER NOT NULL,
    state       TEXT NOT NULL DEFAULT 'opened'
                    CHECK (state IN ('opened', 'started', 'finished')),
    starts_at   TEXT,
    ends_at     TEXT
);

CREATE TABLE IF NOT EXISTS teams (
    id              INTEGER PRIMARY KEY,
    name            TEXT NOT NULL,
    creator         INTEGER NOT NULL REFERENCES participants(id),
    tournament_id   INTEGER NOT NULL REFERENCES tournaments(id) ON DELETE CASCADE,
    rank            INTEGER,
    confirmed       INTEGER NOT NULL DEFAULT 0 CHECK (confirmed IN (0, 1)),
    UNIQUE (tournament_id, name),
    UNIQUE (id, tournament_id),
    FOREIGN KEY (creator, id) REFERENCES enrollments (participant_id, team_id)
        DEFERRABLE INITIALLY DEFERRED
);

CREATE TABLE IF NOT EXISTS enrollments (
    participant_id  INTEGER NOT NULL REFERENCES participants(id) ON DELETE CASCADE,
    team_id         INTEGER NOT NULL,
    tournament_id   INTEGER NOT NULL,
    PRIMARY KEY (participant_id, team_id),
    UNIQUE (participant_id, tournament_id),
    FOREIGN KEY (team_id, tournament_id)
        REFERENCES teams(id, tournament_id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS stages (
    id              INTEGER PRIMARY KEY,
    tournament_id   INTEGER NOT NULL REFERENCES tournaments(id) ON DELETE CASCADE,
    position        INTEGER NOT NULL,
    name            TEXT NOT NULL,
    type            TEXT NOT NULL
                        CHECK (type IN
                        ('single_elim','double_elim','round_robin','free_for_all','speedrun', 'manual')),
    state           TEXT NOT NULL DEFAULT 'pending'
                        CHECK (state IN
                        ('pending','running','finished')),
    settings        TEXT NOT NULL DEFAULT '{}',
    UNIQUE (tournament_id, position)
);

CREATE TABLE IF NOT EXISTS stage_advancements (
    from_stage_id   INTEGER NOT NULL REFERENCES stages(id) ON DELETE CASCADE,
    to_stage_id     INTEGER NOT NULL REFERENCES stages(id) ON DELETE CASCADE,
    rank_from       INTEGER NOT NULL,
    rank_to         INTEGER NOT NULL,
    PRIMARY KEY (from_stage_id, to_stage_id),
    CHECK (from_stage_id <> to_stage_id)
);

CREATE TABLE IF NOT EXISTS stage_rankings (
    stage_id    INTEGER NOT NULL REFERENCES stages(id) ON DELETE CASCADE,
    team_id     INTEGER NOT NULL REFERENCES teams(id),
    rank        INTEGER NOT NULL,
    PRIMARY KEY (stage_id, team_id)
);

CREATE TABLE IF NOT EXISTS matches (
    id                  INTEGER PRIMARY KEY,
    stage_id            INTEGER NOT NULL REFERENCES stages(id) ON DELETE CASCADE,
    round               INTEGER NOT NULL,
    bracket             TEXT NOT NULL DEFAULT 'main'
                            CHECK (bracket IN ('main','winners','losers','grand_final','third_place'))

);

CREATE TABLE IF NOT EXISTS match_slots (
    match_id    INTEGER NOT NULL REFERENCES matches(id) ON DELETE CASCADE,
    slot        INTEGER NOT NULL,
    team_id     INTEGER REFERENCES teams(id),
    is_bye      INTEGER CHECK (is_bye IN (0, 1)),
    placement   INTEGER,
    score       REAL,
    PRIMARY KEY (match_id, slot),
    UNIQUE (match_id, slot),
    UNIQUE (match_id, team_id)
);

CREATE TABLE IF NOT EXISTS match_advancements (
    from_match_id   INTEGER NOT NULL REFERENCES matches(id) ON DELETE CASCADE,
    placement       INTEGER NOT NULL,
    to_match_id     INTEGER NOT NULL,
    to_slot         INTEGER NOT NULL,
    FOREIGN KEY (to_match_id, to_slot) REFERENCES match_slots(match_id, slot) ON DELETE CASCADE
    PRIMARY KEY (from_match_id, placement),
    UNIQUE (to_match_id, to_slot)
);

CREATE TABLE IF NOT EXISTS ranking_points (
    number_of_teams INTEGER NOT NULL,
    rank            INTEGER NOT NULL,
    points          INTEGER NOT NULL,
    PRIMARY KEY (number_of_teams, rank)
);

CREATE TABLE IF NOT EXISTS bonus_points(
    id              INTEGER PRIMARY KEY,
    participant_id  INTEGER NOT NULL REFERENCES participants(id) ON DELETE CASCADE,
    points          INTEGER NOT NULL,
    justification   TEXT NOT NULL
);

-- Views
CREATE VIEW IF NOT EXISTS match_status AS
SELECT m.id AS match_id,
    CASE
        WHEN NOT EXISTS (
            SELECT 1 FROM match_slots s
            WHERE s.match_id = m.id AND s.placement IS NULL
            ) THEN 'finished'
        WHEN NOT EXISTS (
            SELECT 1 FROM match_slots s
            WHERE s.match_id = m.id AND s.team_id IS NULL
            )   THEN 'ready'
        ELSE 'pending'
    END AS state
FROM matches m;

CREATE VIEW IF NOT EXISTS participant_points AS
SELECT p.id AS participant_id,
    COALESCE((SELECT SUM(rp.points)
        FROM enrollments e
            JOIN teams t ON t.id = e.team_id AND t.rank IS NOT NULL
            JOIN ranking_points rp
            ON rp.rank = t.rank
            AND rp.number_of_teams = (
                SELECT COUNT(*) FROM teams t2
                WHERE t2.tournament_id = t.tournament_id
                AND t2.confirmed = 1)
                WHERE e.participant_id = p.id), 0)
    + COALESCE((SELECT SUM(points)
        FROM bonus_points b
            WHERE b.participant_id = p.id), 0) AS points
FROM participants p;

CREATE TABLE IF NOT EXISTS bingo (
    mapping INTEGER NOT NULL,
    id INTEGER PRIMARY KEY,
    "name" TEXT,
    points INTEGER,
    UNIQUE (id),
    UNIQUE (mapping),
    UNIQUE ("name")
);

CREATE TABLE IF NOT EXISTS participants_bingos (
    participant_id INTEGER NOT NULL REFERENCES participants(id) ON DELETE CASCADE,
    bingo_id INTEGER NOT NULL REFERENCES bingo(id) ON DELETE CASCADE,
    completed INTEGER NOT NULL DEFAULT 0 CHECK (completed IN (0, 1)),
    PRIMARY KEY (participant_id, bingo_id)
);

CREATE TABLE IF NOT EXISTS bingo_line_points (
    id INTEGER PRIMARY KEY,
    points INTEGER NOT NULL
);

----------------------------------------

CREATE TABLE IF NOT EXISTS team_matches (
    match_id INTEGER NOT NULL,
    team_id INTEGER NOT NULL,
    score INTEGER,
    PRIMARY KEY (match_id, team_id),
    FOREIGN KEY (match_id) REFERENCES matches(id),
    FOREIGN KEY (team_id) REFERENCES teams(id)
);

CREATE TABLE IF NOT EXISTS matches_rr (
    id INTEGER PRIMARY KEY,
    tournament_id INTEGER NOT NULL,
    tournament_stage INTEGER NOT NULL,
    FOREIGN KEY (tournament_id) REFERENCES tournaments(id)
);

CREATE TABLE IF NOT EXISTS team_matches_rr(
    match_id INTEGER NOT NULL,
    team_id INTEGER NOT NULL,
    score INTEGER,
    next_match INTEGER REFERENCES matches_rr(id),
    PRIMARY KEY (match_id, team_id),
    FOREIGN KEY (match_id) REFERENCES matches_rr(id),
    FOREIGN KEY (team_id) REFERENCES teams(id)
);