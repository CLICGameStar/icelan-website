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

CREATE TABLE IF NOT EXISTS website_admins (
    discord_id  TEXT PRIMARY KEY NOT NULL,
    granted_by  TEXT NOT NULL,
    granted_at  TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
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
    group_id            INTEGER NOT NULL DEFAULT 0,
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

CREATE TABLE IF NOT EXISTS challenge(
    challenge_id INTEGER PRIMARY KEY AUTOINCREMENT,
    position INTEGER NOT NULL UNIQUE CHECK (
        position = 0 OR (
            position / 10 BETWEEN 1 AND 5 AND position % 10 BETWEEN 1 AND 5
        )
    ),
    points INTEGER NOT NULL,
    description TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS bingos(
    participant_id INTEGER NOT NULL REFERENCES participants(id) ON DELETE CASCADE,
    challenge_id INTEGER NOT NULL REFERENCES challenge(challenge_id) ON DELETE CASCADE,
    PRIMARY KEY (participant_id, challenge_id)
);

CREATE TABLE IF NOT EXISTS bingo_settings(
    setting TEXT PRIMARY KEY,
    value INTEGER NOT NULL CHECK (value >= 0)
);

INSERT OR IGNORE INTO bingo_settings(setting, value) VALUES ('line_bonus', 5);

WITH RECURSIVE bingo_slots(challenge_id) AS (
    SELECT 1
    UNION ALL
    SELECT challenge_id + 1 FROM bingo_slots WHERE challenge_id < 25
)
INSERT OR IGNORE INTO challenge(challenge_id, position, points, description)
SELECT challenge_id,
       ((challenge_id - 1) / 5 + 1) * 10 + ((challenge_id - 1) % 5 + 1),
       0,
       'Défi ' || printf('%02d', challenge_id)
FROM bingo_slots;

-- Views
DROP VIEW IF EXISTS participant_points;
DROP VIEW IF EXISTS participant_bingo_points;
CREATE VIEW participant_bingo_points AS
SELECT p.id AS participant_id,
    COALESCE((SELECT SUM(c.points)
        FROM bingos b
            JOIN challenge c ON c.challenge_id = b.challenge_id
        WHERE b.participant_id = p.id
          AND c.position / 10 BETWEEN 1 AND 5
          AND c.position % 10 BETWEEN 1 AND 5), 0)
    + COALESCE((SELECT value FROM bingo_settings WHERE setting = 'line_bonus'), 5) * (
        (SELECT COUNT(*) FROM (
            SELECT c.position / 10 AS line_index
            FROM bingos b JOIN challenge c ON c.challenge_id = b.challenge_id
            WHERE b.participant_id = p.id
              AND c.position / 10 BETWEEN 1 AND 5
              AND c.position % 10 BETWEEN 1 AND 5
            GROUP BY line_index HAVING COUNT(*) = 5
        ))
        + (SELECT COUNT(*) FROM (
            SELECT c.position % 10 AS line_index
            FROM bingos b JOIN challenge c ON c.challenge_id = b.challenge_id
            WHERE b.participant_id = p.id
              AND c.position / 10 BETWEEN 1 AND 5
              AND c.position % 10 BETWEEN 1 AND 5
            GROUP BY line_index HAVING COUNT(*) = 5
        ))
    ) AS points
FROM participants p;

CREATE VIEW participant_points AS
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
            WHERE b.participant_id = p.id), 0)
    + COALESCE((SELECT bp.points
        FROM participant_bingo_points bp
        WHERE bp.participant_id = p.id), 0) AS points
FROM participants p;