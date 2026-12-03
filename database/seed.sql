-- Development seed (applied at every start when NODE_ENV=development, so everything is idempotent).
-- To start from scratch, delete the database file and restart.
--
-- >>> TO TEST THE BOT WITH YOUR OWN DISCORD ACCOUNTS <<<
-- Replace the six TESTER_* values below with yours (Discord user ID, Discord username), THEN delete the
-- database file so they get inserted. Tester 1 and 2 are the only two participants of `seed-duel`, so you
-- can play both sides of a match and try `/report_score` (with two accounts, or one + `/set_match_result`).
-- Get an ID with Discord developer mode: right click on a user > Copy User ID.
--
-- What is seeded (all tournaments are open with confirmed teams, ready for `/start_tournament`):
--   seed-manual      6 players   /start_tournament format:Manuel
--   seed-single      8 players   Single Elimination
--   seed-double      6 players   Double Elimination (byes)
--   seed-roundrobin  5 players   Round Robin
--   seed-pool        8 players   Poule + phase finale (qualifies:4)
--   seed-pools       8 players   2 poules of 4, 2 qualify per pool for a 4-player final bracket
--                    Start it with /start_tournament tournoi:seed-pools format:pool_and_final poules:2 qualifies_par_poule:2
--   seed-ffa         6 players   Free for all
--   seed-duos        4 teams of 2 (any bracket format, to test team tournaments)
--   seed-duel        the 2 testers (Single Elimination = one match to report)
--   seed-finished    finished tournament, to see a final ranking and points (`/tournament_data`)
--   seed-trackmania  solo speedrun with times       seed-peak  speedrun in teams of 2 with times
-- Fake players use IDs 9000000000000000NN: the bot can't DM/role them, but every command that only
-- reads or writes the database works with them.
BEGIN TRANSACTION;

-- Testers (EDIT ME)
INSERT OR IGNORE INTO participants(first_name, family_name, username, discord_username, discord_id) VALUES
    ('Alyx', 'Cornu', 'HackFight', 'hackfight', '691967643728609290'),
    ('Azzie', 'Truc', 'NotAFurry', 'zuul_notafurry', '565957535417368586');

-- Fake players
INSERT OR IGNORE INTO participants(first_name, family_name, username, discord_username, discord_id) VALUES
    ('Alice', 'Test', 'alice', 'alice_discord', '900000000000000001'),
    ('Bob', 'Test', 'bob', 'bob_discord', '900000000000000002'),
    ('Chloe', 'Test', 'chloe', 'chloe_discord', '900000000000000003'),
    ('David', 'Test', 'david', 'david_discord', '900000000000000004'),
    ('Emma', 'Test', 'emma', 'emma_discord', '900000000000000005'),
    ('Felix', 'Test', 'felix', 'felix_discord', '900000000000000006'),
    ('Gaia', 'Test', 'gaia', 'gaia_discord', '900000000000000007'),
    ('Hugo', 'Test', 'hugo', 'hugo_discord', '900000000000000008'),
    ('Iris', 'Test', 'iris', 'iris_discord', '900000000000000009'),
    ('Jules', 'Test', 'jules', 'jules_discord', '900000000000000010'),
    ('Kim', 'Test', 'kim', 'kim_discord', '900000000000000011'),
    ('Leo', 'Test', 'leo', 'leo_discord', '900000000000000012'),
    ('Mia', 'Test', 'mia', 'mia_discord', '900000000000000013'),
    ('Noah', 'Test', 'noah', 'noah_discord', '900000000000000014'),
    ('Olga', 'Test', 'olga', 'olga_discord', '900000000000000015'),
    ('Paul', 'Test', 'paul', 'paul_discord', '900000000000000016'),
    ('Quinn', 'Test', 'quinn', 'quinn_discord', '900000000000000017'),
    ('Rose', 'Test', 'rose', 'rose_discord', '900000000000000018'),
    ('Sam', 'Test', 'sam', 'sam_discord', '900000000000000019'),
    ('Tina', 'Test', 'tina', 'tina_discord', '900000000000000020'),
    ('Uma', 'Test', 'uma', 'uma_discord', '900000000000000021'),
    ('Victor', 'Test', 'victor', 'victor_discord', '900000000000000022'),
    ('Wendy', 'Test', 'wendy', 'wendy_discord', '900000000000000023'),
    ('Xavier', 'Test', 'xavier', 'xavier_discord', '900000000000000024');

-- Legacy preview rows; completed tournaments replace their scale with the automatic formula.
INSERT OR IGNORE INTO ranking_points(number_of_teams, rank, points) VALUES
    (2, 0, 100),
    (2, 1, 70),
    (3, 0, 100),
    (3, 1, 70),
    (3, 2, 50),
    (4, 0, 100),
    (4, 1, 70),
    (4, 2, 50),
    (4, 3, 35),
    (5, 0, 100),
    (5, 1, 70),
    (5, 2, 50),
    (5, 3, 35),
    (5, 4, 25),
    (6, 0, 100),
    (6, 1, 70),
    (6, 2, 50),
    (6, 3, 35),
    (6, 4, 25),
    (6, 5, 18),
    (7, 0, 100),
    (7, 1, 70),
    (7, 2, 50),
    (7, 3, 35),
    (7, 4, 25),
    (7, 5, 18),
    (7, 6, 12),
    (8, 0, 100),
    (8, 1, 70),
    (8, 2, 50),
    (8, 3, 35),
    (8, 4, 25),
    (8, 5, 18),
    (8, 6, 12),
    (8, 7, 8),
    (9, 0, 100),
    (9, 1, 70),
    (9, 2, 50),
    (9, 3, 35),
    (9, 4, 25),
    (9, 5, 18),
    (9, 6, 12),
    (9, 7, 8),
    (9, 8, 5),
    (10, 0, 100),
    (10, 1, 70),
    (10, 2, 50),
    (10, 3, 35),
    (10, 4, 25),
    (10, 5, 18),
    (10, 6, 12),
    (10, 7, 8),
    (10, 8, 5),
    (10, 9, 3),
    (11, 0, 100),
    (11, 1, 70),
    (11, 2, 50),
    (11, 3, 35),
    (11, 4, 25),
    (11, 5, 18),
    (11, 6, 12),
    (11, 7, 8),
    (11, 8, 5),
    (11, 9, 3),
    (11, 10, 2),
    (12, 0, 100),
    (12, 1, 70),
    (12, 2, 50),
    (12, 3, 35),
    (12, 4, 25),
    (12, 5, 18),
    (12, 6, 12),
    (12, 7, 8),
    (12, 8, 5),
    (12, 9, 3),
    (12, 10, 2),
    (12, 11, 1),
    (13, 0, 100),
    (13, 1, 70),
    (13, 2, 50),
    (13, 3, 35),
    (13, 4, 25),
    (13, 5, 18),
    (13, 6, 12),
    (13, 7, 8),
    (13, 8, 5),
    (13, 9, 3),
    (13, 10, 2),
    (13, 11, 1),
    (13, 12, 0),
    (14, 0, 100),
    (14, 1, 70),
    (14, 2, 50),
    (14, 3, 35),
    (14, 4, 25),
    (14, 5, 18),
    (14, 6, 12),
    (14, 7, 8),
    (14, 8, 5),
    (14, 9, 3),
    (14, 10, 2),
    (14, 11, 1),
    (14, 12, 0),
    (14, 13, 0),
    (15, 0, 100),
    (15, 1, 70),
    (15, 2, 50),
    (15, 3, 35),
    (15, 4, 25),
    (15, 5, 18),
    (15, 6, 12),
    (15, 7, 8),
    (15, 8, 5),
    (15, 9, 3),
    (15, 10, 2),
    (15, 11, 1),
    (15, 12, 0),
    (15, 13, 0),
    (15, 14, 0),
    (16, 0, 100),
    (16, 1, 70),
    (16, 2, 50),
    (16, 3, 35),
    (16, 4, 25),
    (16, 5, 18),
    (16, 6, 12),
    (16, 7, 8),
    (16, 8, 5),
    (16, 9, 3),
    (16, 10, 2),
    (16, 11, 1),
    (16, 12, 0),
    (16, 13, 0),
    (16, 14, 0),
    (16, 15, 0);

-- seed-finished has four teams: ceil(30% * 4) = 2 scoring places.
DELETE FROM ranking_points WHERE number_of_teams = 4;
INSERT INTO ranking_points(number_of_teams, rank, points) VALUES (4, 0, 200), (4, 1, 120);

-- Open tournaments
INSERT OR IGNORE INTO tournaments(name, role_id, team_size, state) VALUES ('seed-manual', 'seed-role-seed-manual', 1, 'opened');
INSERT OR IGNORE INTO teams(name, creator, tournament_id, confirmed)
    SELECT p.id || '_' || t.id, p.id, t.id, 1 FROM tournaments t, participants p
    WHERE t.name = 'seed-manual' AND p.username IN ('alice', 'bob', 'chloe', 'david', 'emma', 'felix');
INSERT OR IGNORE INTO enrollments(participant_id, team_id, tournament_id)
    SELECT p.id, tm.id, t.id FROM tournaments t
        JOIN participants p
        JOIN teams tm ON tm.tournament_id = t.id AND tm.name = p.id || '_' || t.id
    WHERE t.name = 'seed-manual' AND p.username IN ('alice', 'bob', 'chloe', 'david', 'emma', 'felix');

INSERT OR IGNORE INTO tournaments(name, role_id, team_size, state) VALUES ('seed-single', 'seed-role-seed-single', 1, 'opened');
INSERT OR IGNORE INTO teams(name, creator, tournament_id, confirmed)
    SELECT p.id || '_' || t.id, p.id, t.id, 1 FROM tournaments t, participants p
    WHERE t.name = 'seed-single' AND p.username IN ('alice', 'bob', 'chloe', 'david', 'emma', 'felix', 'gaia', 'hugo');
INSERT OR IGNORE INTO enrollments(participant_id, team_id, tournament_id)
    SELECT p.id, tm.id, t.id FROM tournaments t
        JOIN participants p
        JOIN teams tm ON tm.tournament_id = t.id AND tm.name = p.id || '_' || t.id
    WHERE t.name = 'seed-single' AND p.username IN ('alice', 'bob', 'chloe', 'david', 'emma', 'felix', 'gaia', 'hugo');

INSERT OR IGNORE INTO tournaments(name, role_id, team_size, state) VALUES ('seed-double', 'seed-role-seed-double', 1, 'opened');
INSERT OR IGNORE INTO teams(name, creator, tournament_id, confirmed)
    SELECT p.id || '_' || t.id, p.id, t.id, 1 FROM tournaments t, participants p
    WHERE t.name = 'seed-double' AND p.username IN ('alice', 'bob', 'chloe', 'david', 'emma', 'felix');
INSERT OR IGNORE INTO enrollments(participant_id, team_id, tournament_id)
    SELECT p.id, tm.id, t.id FROM tournaments t
        JOIN participants p
        JOIN teams tm ON tm.tournament_id = t.id AND tm.name = p.id || '_' || t.id
    WHERE t.name = 'seed-double' AND p.username IN ('alice', 'bob', 'chloe', 'david', 'emma', 'felix');

INSERT OR IGNORE INTO tournaments(name, role_id, team_size, state) VALUES ('seed-roundrobin', 'seed-role-seed-roundrobin', 1, 'opened');
INSERT OR IGNORE INTO teams(name, creator, tournament_id, confirmed)
    SELECT p.id || '_' || t.id, p.id, t.id, 1 FROM tournaments t, participants p
    WHERE t.name = 'seed-roundrobin' AND p.username IN ('alice', 'bob', 'chloe', 'david', 'emma');
INSERT OR IGNORE INTO enrollments(participant_id, team_id, tournament_id)
    SELECT p.id, tm.id, t.id FROM tournaments t
        JOIN participants p
        JOIN teams tm ON tm.tournament_id = t.id AND tm.name = p.id || '_' || t.id
    WHERE t.name = 'seed-roundrobin' AND p.username IN ('alice', 'bob', 'chloe', 'david', 'emma');

INSERT OR IGNORE INTO tournaments(name, role_id, team_size, state) VALUES ('seed-pool', 'seed-role-seed-pool', 1, 'opened');
INSERT OR IGNORE INTO teams(name, creator, tournament_id, confirmed)
    SELECT p.id || '_' || t.id, p.id, t.id, 1 FROM tournaments t, participants p
    WHERE t.name = 'seed-pool' AND p.username IN ('alice', 'bob', 'chloe', 'david', 'emma', 'felix', 'gaia', 'hugo');
INSERT OR IGNORE INTO enrollments(participant_id, team_id, tournament_id)
    SELECT p.id, tm.id, t.id FROM tournaments t
        JOIN participants p
        JOIN teams tm ON tm.tournament_id = t.id AND tm.name = p.id || '_' || t.id
    WHERE t.name = 'seed-pool' AND p.username IN ('alice', 'bob', 'chloe', 'david', 'emma', 'felix', 'gaia', 'hugo');

INSERT OR IGNORE INTO tournaments(name, role_id, team_size, state) VALUES ('seed-pools', 'seed-role-seed-pools', 1, 'opened');
INSERT OR IGNORE INTO teams(name, creator, tournament_id, confirmed)
    SELECT p.id || '_' || t.id, p.id, t.id, 1 FROM tournaments t, participants p
    WHERE t.name = 'seed-pools' AND p.username IN ('alice', 'bob', 'chloe', 'david', 'emma', 'felix', 'gaia', 'hugo');
INSERT OR IGNORE INTO enrollments(participant_id, team_id, tournament_id)
    SELECT p.id, tm.id, t.id FROM tournaments t
        JOIN participants p
        JOIN teams tm ON tm.tournament_id = t.id AND tm.name = p.id || '_' || t.id
    WHERE t.name = 'seed-pools' AND p.username IN ('alice', 'bob', 'chloe', 'david', 'emma', 'felix', 'gaia', 'hugo');

INSERT OR IGNORE INTO tournaments(name, role_id, team_size, state) VALUES ('seed-ffa', 'seed-role-seed-ffa', 1, 'opened');
INSERT OR IGNORE INTO teams(name, creator, tournament_id, confirmed)
    SELECT p.id || '_' || t.id, p.id, t.id, 1 FROM tournaments t, participants p
    WHERE t.name = 'seed-ffa' AND p.username IN ('alice', 'bob', 'chloe', 'david', 'emma', 'felix');
INSERT OR IGNORE INTO enrollments(participant_id, team_id, tournament_id)
    SELECT p.id, tm.id, t.id FROM tournaments t
        JOIN participants p
        JOIN teams tm ON tm.tournament_id = t.id AND tm.name = p.id || '_' || t.id
    WHERE t.name = 'seed-ffa' AND p.username IN ('alice', 'bob', 'chloe', 'david', 'emma', 'felix');

INSERT OR IGNORE INTO tournaments(name, role_id, team_size, state) VALUES ('seed-duel', 'seed-role-seed-duel', 1, 'opened');
INSERT OR IGNORE INTO teams(name, creator, tournament_id, confirmed)
    SELECT p.id || '_' || t.id, p.id, t.id, 1 FROM tournaments t, participants p
    WHERE t.name = 'seed-duel' AND p.username IN ('tester1', 'tester2');
INSERT OR IGNORE INTO enrollments(participant_id, team_id, tournament_id)
    SELECT p.id, tm.id, t.id FROM tournaments t
        JOIN participants p
        JOIN teams tm ON tm.tournament_id = t.id AND tm.name = p.id || '_' || t.id
    WHERE t.name = 'seed-duel' AND p.username IN ('tester1', 'tester2');

INSERT OR IGNORE INTO tournaments(name, role_id, team_size, state) VALUES ('seed-duos', 'seed-role-seed-duos', 2, 'opened');
INSERT OR IGNORE INTO teams(name, creator, tournament_id, confirmed)
    SELECT 'Team Alpha', p.id, t.id, 1 FROM tournaments t, participants p
    WHERE t.name = 'seed-duos' AND p.username = 'alice';
INSERT OR IGNORE INTO enrollments(participant_id, team_id, tournament_id)
    SELECT p.id, tm.id, t.id FROM tournaments t
        JOIN teams tm ON tm.tournament_id = t.id AND tm.name = 'Team Alpha'
        JOIN participants p
    WHERE t.name = 'seed-duos' AND p.username IN ('alice', 'bob');
INSERT OR IGNORE INTO teams(name, creator, tournament_id, confirmed)
    SELECT 'Team Bravo', p.id, t.id, 1 FROM tournaments t, participants p
    WHERE t.name = 'seed-duos' AND p.username = 'chloe';
INSERT OR IGNORE INTO enrollments(participant_id, team_id, tournament_id)
    SELECT p.id, tm.id, t.id FROM tournaments t
        JOIN teams tm ON tm.tournament_id = t.id AND tm.name = 'Team Bravo'
        JOIN participants p
    WHERE t.name = 'seed-duos' AND p.username IN ('chloe', 'david');
INSERT OR IGNORE INTO teams(name, creator, tournament_id, confirmed)
    SELECT 'Team Charlie', p.id, t.id, 1 FROM tournaments t, participants p
    WHERE t.name = 'seed-duos' AND p.username = 'emma';
INSERT OR IGNORE INTO enrollments(participant_id, team_id, tournament_id)
    SELECT p.id, tm.id, t.id FROM tournaments t
        JOIN teams tm ON tm.tournament_id = t.id AND tm.name = 'Team Charlie'
        JOIN participants p
    WHERE t.name = 'seed-duos' AND p.username IN ('emma', 'felix');
INSERT OR IGNORE INTO teams(name, creator, tournament_id, confirmed)
    SELECT 'Team Delta', p.id, t.id, 1 FROM tournaments t, participants p
    WHERE t.name = 'seed-duos' AND p.username = 'gaia';
INSERT OR IGNORE INTO enrollments(participant_id, team_id, tournament_id)
    SELECT p.id, tm.id, t.id FROM tournaments t
        JOIN teams tm ON tm.tournament_id = t.id AND tm.name = 'Team Delta'
        JOIN participants p
    WHERE t.name = 'seed-duos' AND p.username IN ('gaia', 'hugo');

-- A finished tournament: final ranking stored (teams.rank is 0-based), points visible to admins only
INSERT OR IGNORE INTO tournaments(name, role_id, team_size, state) VALUES ('seed-finished', 'seed-role-seed-finished', 1, 'finished');
INSERT OR IGNORE INTO teams(name, creator, tournament_id, confirmed)
    SELECT p.id || '_' || t.id, p.id, t.id, 1 FROM tournaments t, participants p
    WHERE t.name = 'seed-finished' AND p.username IN ('mia', 'noah', 'olga', 'paul');
INSERT OR IGNORE INTO enrollments(participant_id, team_id, tournament_id)
    SELECT p.id, tm.id, t.id FROM tournaments t
        JOIN participants p
        JOIN teams tm ON tm.tournament_id = t.id AND tm.name = p.id || '_' || t.id
    WHERE t.name = 'seed-finished' AND p.username IN ('mia', 'noah', 'olga', 'paul');
UPDATE teams SET rank = CASE (SELECT p.username FROM enrollments e JOIN participants p ON p.id = e.participant_id WHERE e.team_id = teams.id)
    WHEN 'mia' THEN 0
    WHEN 'noah' THEN 1
    WHEN 'olga' THEN 2
    WHEN 'paul' THEN 3
    END
    WHERE tournament_id = (SELECT id FROM tournaments WHERE name = 'seed-finished') AND rank IS NULL;
INSERT OR IGNORE INTO stages(tournament_id, position, name, type, state)
    SELECT id, 0, 'Classement manuel', 'manual', 'finished' FROM tournaments WHERE name = 'seed-finished';
INSERT INTO matches(stage_id, round, bracket)
    SELECT s.id, 0, 'main' FROM stages s JOIN tournaments t ON t.id = s.tournament_id
    WHERE t.name = 'seed-finished' AND NOT EXISTS (SELECT 1 FROM matches m WHERE m.stage_id = s.id);
INSERT OR IGNORE INTO match_slots(match_id, slot, team_id, is_bye, placement)
    SELECT m.id, tm.rank, tm.id, 0, tm.rank + 1 FROM matches m
        JOIN stages s ON s.id = m.stage_id JOIN tournaments t ON t.id = s.tournament_id
        JOIN teams tm ON tm.tournament_id = t.id
    WHERE t.name = 'seed-finished';
INSERT OR IGNORE INTO stage_rankings(stage_id, team_id, rank)
    SELECT s.id, tm.id, tm.rank FROM stages s JOIN tournaments t ON t.id = s.tournament_id
        JOIN teams tm ON tm.tournament_id = t.id WHERE t.name = 'seed-finished';

-- Speedrun seed-trackmania
INSERT OR IGNORE INTO tournaments(name, role_id, team_size, state) VALUES ('seed-trackmania', 'seed-role-seed-trackmania', 1, 'started');
INSERT OR IGNORE INTO stages(tournament_id, position, name, type, state)
    SELECT id, 0, 'Speedrun', 'speedrun', 'running' FROM tournaments WHERE name = 'seed-trackmania';
UPDATE stages SET name = 'Carte 1'
    WHERE tournament_id = (SELECT id FROM tournaments WHERE name = 'seed-trackmania')
        AND position = 0 AND type = 'speedrun';
INSERT OR IGNORE INTO stages(tournament_id, position, name, type, state)
    SELECT t.id, maps.position, 'Carte ' || (maps.position + 1), 'speedrun', 'running'
    FROM tournaments t
    CROSS JOIN (SELECT 1 AS position UNION ALL SELECT 2 UNION ALL SELECT 3) maps
    WHERE t.name = 'seed-trackmania';
INSERT INTO matches(stage_id, round, bracket)
    SELECT s.id, 0, 'main' FROM stages s JOIN tournaments t ON t.id = s.tournament_id
    WHERE t.name = 'seed-trackmania' AND NOT EXISTS (SELECT 1 FROM matches m WHERE m.stage_id = s.id);
INSERT OR IGNORE INTO teams(name, creator, tournament_id, confirmed)
    SELECT p.id || '_' || t.id, p.id, t.id, 1 FROM tournaments t, participants p
    WHERE t.name = 'seed-trackmania' AND p.username IN ('quinn');
INSERT OR IGNORE INTO enrollments(participant_id, team_id, tournament_id)
    SELECT p.id, tm.id, t.id FROM tournaments t
        JOIN participants p
        JOIN teams tm ON tm.tournament_id = t.id AND tm.name = p.id || '_' || t.id
    WHERE t.name = 'seed-trackmania' AND p.username IN ('quinn');
INSERT OR IGNORE INTO match_slots(match_id, slot, team_id, is_bye, placement, score)
    SELECT m.id, 0, tm.id, 0, 1, 52.318 FROM matches m
        JOIN stages s ON s.id = m.stage_id JOIN tournaments t ON t.id = s.tournament_id
        JOIN teams tm ON tm.tournament_id = t.id AND tm.name = (SELECT p.id || '_' || t.id FROM participants p WHERE p.username = 'quinn')
    WHERE t.name = 'seed-trackmania' AND s.position = 0;
INSERT OR IGNORE INTO teams(name, creator, tournament_id, confirmed)
    SELECT p.id || '_' || t.id, p.id, t.id, 1 FROM tournaments t, participants p
    WHERE t.name = 'seed-trackmania' AND p.username IN ('rose');
INSERT OR IGNORE INTO enrollments(participant_id, team_id, tournament_id)
    SELECT p.id, tm.id, t.id FROM tournaments t
        JOIN participants p
        JOIN teams tm ON tm.tournament_id = t.id AND tm.name = p.id || '_' || t.id
    WHERE t.name = 'seed-trackmania' AND p.username IN ('rose');
INSERT OR IGNORE INTO match_slots(match_id, slot, team_id, is_bye, placement, score)
    SELECT m.id, 1, tm.id, 0, 2, 53.07 FROM matches m
        JOIN stages s ON s.id = m.stage_id JOIN tournaments t ON t.id = s.tournament_id
        JOIN teams tm ON tm.tournament_id = t.id AND tm.name = (SELECT p.id || '_' || t.id FROM participants p WHERE p.username = 'rose')
    WHERE t.name = 'seed-trackmania' AND s.position = 0;
INSERT OR IGNORE INTO teams(name, creator, tournament_id, confirmed)
    SELECT p.id || '_' || t.id, p.id, t.id, 1 FROM tournaments t, participants p
    WHERE t.name = 'seed-trackmania' AND p.username IN ('sam');
INSERT OR IGNORE INTO enrollments(participant_id, team_id, tournament_id)
    SELECT p.id, tm.id, t.id FROM tournaments t
        JOIN participants p
        JOIN teams tm ON tm.tournament_id = t.id AND tm.name = p.id || '_' || t.id
    WHERE t.name = 'seed-trackmania' AND p.username IN ('sam');
INSERT OR IGNORE INTO match_slots(match_id, slot, team_id, is_bye, placement, score)
    SELECT m.id, 2, tm.id, 0, 3, 55.9 FROM matches m
        JOIN stages s ON s.id = m.stage_id JOIN tournaments t ON t.id = s.tournament_id
        JOIN teams tm ON tm.tournament_id = t.id AND tm.name = (SELECT p.id || '_' || t.id FROM participants p WHERE p.username = 'sam')
    WHERE t.name = 'seed-trackmania' AND s.position = 0;
INSERT OR IGNORE INTO teams(name, creator, tournament_id, confirmed)
    SELECT p.id || '_' || t.id, p.id, t.id, 1 FROM tournaments t, participants p
    WHERE t.name = 'seed-trackmania' AND p.username IN ('tina');
INSERT OR IGNORE INTO enrollments(participant_id, team_id, tournament_id)
    SELECT p.id, tm.id, t.id FROM tournaments t
        JOIN participants p
        JOIN teams tm ON tm.tournament_id = t.id AND tm.name = p.id || '_' || t.id
    WHERE t.name = 'seed-trackmania' AND p.username IN ('tina');
INSERT OR IGNORE INTO match_slots(match_id, slot, team_id, is_bye, placement, score)
    SELECT m.id, 3, tm.id, 0, 4, 61.44 FROM matches m
        JOIN stages s ON s.id = m.stage_id JOIN tournaments t ON t.id = s.tournament_id
        JOIN teams tm ON tm.tournament_id = t.id AND tm.name = (SELECT p.id || '_' || t.id FROM participants p WHERE p.username = 'tina')
    WHERE t.name = 'seed-trackmania' AND s.position = 0;
INSERT OR IGNORE INTO teams(name, creator, tournament_id, confirmed)
    SELECT p.id || '_' || t.id, p.id, t.id, 1 FROM tournaments t, participants p
    WHERE t.name = 'seed-trackmania' AND p.username IN ('uma');
INSERT OR IGNORE INTO enrollments(participant_id, team_id, tournament_id)
    SELECT p.id, tm.id, t.id FROM tournaments t
        JOIN participants p
        JOIN teams tm ON tm.tournament_id = t.id AND tm.name = p.id || '_' || t.id
    WHERE t.name = 'seed-trackmania' AND p.username IN ('uma');
INSERT OR IGNORE INTO match_slots(match_id, slot, team_id, is_bye, placement, score)
    SELECT m.id, 4, tm.id, 0, 5, 75.0 FROM matches m
        JOIN stages s ON s.id = m.stage_id JOIN tournaments t ON t.id = s.tournament_id
        JOIN teams tm ON tm.tournament_id = t.id AND tm.name = (SELECT p.id || '_' || t.id FROM participants p WHERE p.username = 'uma')
    WHERE t.name = 'seed-trackmania' AND s.position = 0;
WITH map_times(position, username, score) AS (VALUES
    (1, 'quinn', 48.5), (1, 'rose', 54.2), (1, 'sam', 53.1), (1, 'tina', 59.1), (1, 'uma', 72.0),
    (2, 'quinn', 54.0), (2, 'rose', 51.0), (2, 'sam', 50.0), (2, 'tina', 61.0), (2, 'uma', 74.0),
    (3, 'quinn', 62.0), (3, 'rose', 48.0), (3, 'sam', 58.0), (3, 'tina', 57.0), (3, 'uma', 70.0)
), ranked_times AS (
    SELECT position, username, score,
        RANK() OVER (PARTITION BY position ORDER BY score) AS placement
    FROM map_times
)
INSERT OR IGNORE INTO match_slots(match_id, slot, team_id, is_bye, placement, score)
    SELECT m.id, p.id, tm.id, 0, ranked_times.placement, ranked_times.score
    FROM ranked_times
        JOIN tournaments t ON t.name = 'seed-trackmania'
        JOIN stages s ON s.tournament_id = t.id AND s.position = ranked_times.position
        JOIN matches m ON m.stage_id = s.id
        JOIN participants p ON p.username = ranked_times.username
        JOIN teams tm ON tm.tournament_id = t.id AND tm.name = p.id || '_' || t.id;

-- Speedrun seed-peak
INSERT OR IGNORE INTO tournaments(name, role_id, team_size, state) VALUES ('seed-peak', 'seed-role-seed-peak', 2, 'started');
INSERT OR IGNORE INTO stages(tournament_id, position, name, type, state)
    SELECT id, 0, 'Speedrun', 'speedrun', 'running' FROM tournaments WHERE name = 'seed-peak';
INSERT INTO matches(stage_id, round, bracket)
    SELECT s.id, 0, 'main' FROM stages s JOIN tournaments t ON t.id = s.tournament_id
    WHERE t.name = 'seed-peak' AND NOT EXISTS (SELECT 1 FROM matches m WHERE m.stage_id = s.id);
INSERT OR IGNORE INTO teams(name, creator, tournament_id, confirmed)
    SELECT 'Les Grimpeurs', p.id, t.id, 1 FROM tournaments t, participants p
    WHERE t.name = 'seed-peak' AND p.username = 'victor';
INSERT OR IGNORE INTO enrollments(participant_id, team_id, tournament_id)
    SELECT p.id, tm.id, t.id FROM tournaments t
        JOIN teams tm ON tm.tournament_id = t.id AND tm.name = 'Les Grimpeurs'
        JOIN participants p
    WHERE t.name = 'seed-peak' AND p.username IN ('victor', 'wendy');
INSERT OR IGNORE INTO match_slots(match_id, slot, team_id, is_bye, placement, score)
    SELECT m.id, 0, tm.id, 0, 1, 1425.5 FROM matches m
        JOIN stages s ON s.id = m.stage_id JOIN tournaments t ON t.id = s.tournament_id
        JOIN teams tm ON tm.tournament_id = t.id AND tm.name = 'Les Grimpeurs'
    WHERE t.name = 'seed-peak';
INSERT OR IGNORE INTO teams(name, creator, tournament_id, confirmed)
    SELECT 'Team Brume', p.id, t.id, 1 FROM tournaments t, participants p
    WHERE t.name = 'seed-peak' AND p.username = 'xavier';
INSERT OR IGNORE INTO enrollments(participant_id, team_id, tournament_id)
    SELECT p.id, tm.id, t.id FROM tournaments t
        JOIN teams tm ON tm.tournament_id = t.id AND tm.name = 'Team Brume'
        JOIN participants p
    WHERE t.name = 'seed-peak' AND p.username IN ('xavier', 'alice');
INSERT OR IGNORE INTO match_slots(match_id, slot, team_id, is_bye, placement, score)
    SELECT m.id, 1, tm.id, 0, 2, 1610.25 FROM matches m
        JOIN stages s ON s.id = m.stage_id JOIN tournaments t ON t.id = s.tournament_id
        JOIN teams tm ON tm.tournament_id = t.id AND tm.name = 'Team Brume'
    WHERE t.name = 'seed-peak';
INSERT OR IGNORE INTO teams(name, creator, tournament_id, confirmed)
    SELECT 'Sans Corde', p.id, t.id, 1 FROM tournaments t, participants p
    WHERE t.name = 'seed-peak' AND p.username = 'bob';
INSERT OR IGNORE INTO enrollments(participant_id, team_id, tournament_id)
    SELECT p.id, tm.id, t.id FROM tournaments t
        JOIN teams tm ON tm.tournament_id = t.id AND tm.name = 'Sans Corde'
        JOIN participants p
    WHERE t.name = 'seed-peak' AND p.username IN ('bob', 'chloe');
INSERT OR IGNORE INTO match_slots(match_id, slot, team_id, is_bye, placement, score)
    SELECT m.id, 2, tm.id, 0, 3, 1999.9 FROM matches m
        JOIN stages s ON s.id = m.stage_id JOIN tournaments t ON t.id = s.tournament_id
        JOIN teams tm ON tm.tournament_id = t.id AND tm.name = 'Sans Corde'
    WHERE t.name = 'seed-peak';

COMMIT TRANSACTION;
