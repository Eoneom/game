-- Synthetic data for `scripts/migration-roundtrip.sh`: larger than the live alpha, entirely generated (no real data).
-- Run with psql (`-v ON_ERROR_STOP=1`) on a scratch database migrated to the level just before the tested migration.
-- Sizes come from psql variables (defaults below). Each section runs only when its tables exist at that level, so the
-- seed also works a few migrations back; a column added later as NOT NULL without default makes it fail loudly.
\set ON_ERROR_STOP 1
\if :{?players}
\else
  \set players 400
\endif
\if :{?cities_per_player}
\else
  \set cities_per_player 5
\endif
\if :{?reports_per_player}
\else
  \set reports_per_player 60
\endif

SELECT
  to_regclass('public.world') IS NOT NULL AS has_world,
  to_regclass('public.world_event') IS NOT NULL AS has_world_event,
  to_regclass('public.world_event_participant') IS NOT NULL AS has_participant,
  to_regclass('public.report_troop') IS NOT NULL AS has_report_troop,
  to_regclass('public.building_upgrade_queue') IS NOT NULL AS has_building_queue,
  to_regclass('public.technology_research_queue') IS NOT NULL AS has_research_queue,
  to_regclass('public.troop_recruit_queue') IS NOT NULL AS has_recruit_queue,
  to_regclass('public.outpost') IS NOT NULL AS has_outpost,
  to_regclass('public.movement') IS NOT NULL AS has_movement
\gset

BEGIN;

-- The world: a square of cells large enough for every city and outpost.
\if :has_world
INSERT INTO world (id, seed, size, generator_version) VALUES (1, 42, 160, 1) ON CONFLICT DO NOTHING;
\endif
INSERT INTO cell (x, y, plastic_coefficient, mushroom_coefficient, solar_coefficient, water_coefficient, terrain, altitude)
SELECT x, y,
  0.5 + ((x * 7 + y * 13) % 10) / 10.0,
  0.5 + ((x * 11 + y * 3) % 10) / 10.0,
  0.5 + ((x * 5 + y * 17) % 10) / 10.0,
  0.5 + ((x * 3 + y * 7) % 10) / 10.0,
  (ARRAY['plain', 'forest', 'desert', 'mountain', 'swamp', 'ruins'])[1 + ((x + y) % 6)],
  ((x * 31 + y * 17) % 200)::smallint
FROM generate_series(1, 160) AS x, generate_series(1, 160) AS y;

-- Players: generic names, every faction, one system player in fifty.
INSERT INTO player (name, faction_code, system_controlled, created_at)
SELECT format('player-%s', lpad(n::text, 4, '0')),
  (ARRAY['the_confederation', 'the_technological_singularity', 'the_ash_liturgy', 'the_symbiosis', 'the_bastion_order'])[1 + (n % 5)],
  n % 50 = 0,
  now() - make_interval(days => n % 60)
FROM generate_series(1, :players) AS n;

CREATE TEMP TABLE seed_player AS
SELECT id, row_number() OVER (ORDER BY name) AS n FROM player;

-- Cities: spread over the grid, one cell each.
CREATE TEMP TABLE seed_city_cell AS
SELECT p.id AS player_id, p.n, k, c.id AS cell_id, c.x, c.y
FROM seed_player p
CROSS JOIN generate_series(1, :cities_per_player) AS k
JOIN cell c
  ON c.x = 1 + (((p.n - 1) * :cities_per_player + k - 1) % 80) * 2
 AND c.y = 1 + (((p.n - 1) * :cities_per_player + k - 1) / 80) * 2;

INSERT INTO city (player_id, name, cell_id)
SELECT player_id, format('Ville %s-%s', n, k), cell_id FROM seed_city_cell;

INSERT INTO resource_stock (cell_id, plastic, mushroom, plasma, water, last_plastic_gather, last_mushroom_gather, last_plasma_gather, last_water_gather)
SELECT cell_id, 1000 + (n * 37) % 50000, 800 + (n * 53) % 40000, (n * 17) % 9000, (n * 23) % 7000, now(), now(), now(), now()
FROM seed_city_cell;

-- Codes that a migration added to every city or player: seeded only once that migration ran, so the target's own
-- rows (and its down) see the data production had. Add a line when a migration backfills a new code.
CREATE TEMP TABLE seed_code_since (code text PRIMARY KEY, since text NOT NULL);
INSERT INTO seed_code_since VALUES
  ('outpost_expansion', '00008'), ('advanced_recycling', '00010'), ('agronomy', '00010'),
  ('ballistic_alloys', '00010'), ('organic_plating', '00010'), ('plasma_containment', '00010'),
  ('storage_compression', '00010'), ('tactical_propulsion', '00010'), ('command_center', '00011'),
  ('underground_shelter', '00011'), ('city_wall', '00012'), ('fortification', '00012'),
  ('espionage', '00013'), ('detection', '00013'), ('water_purifier', '00017'), ('trading_post', '00017'),
  ('terraforming_station', '00034'), ('city_extension', '00045'), ('refectory', '00046'),
  ('rationing', '00046'), ('field_rations', '00046');
CREATE TEMP VIEW seed_code_ok AS
SELECT s.code FROM seed_code_since s
WHERE EXISTS (SELECT 1 FROM kysely_migration m WHERE m.name LIKE s.since || '\_%');

-- Buildings: every building code in every city, at varied levels.
INSERT INTO building (city_id, code, level)
SELECT c.id, b.code, (abs(hashtext(c.id::text || b.code)) % 40)
FROM city c
CROSS JOIN (VALUES ('recycling_plant'), ('plastic_warehouse'), ('mushroom_farm'), ('mushroom_warehouse'), ('research_lab'),
  ('cloning_factory'), ('solar_panel'), ('central_inductor'), ('command_center'), ('underground_shelter'), ('city_wall'),
  ('city_extension'), ('water_purifier'), ('trading_post'), ('reliquary'), ('terraforming_station'), ('refectory')) AS b(code)
WHERE b.code NOT IN (SELECT code FROM seed_code_since) OR b.code IN (SELECT code FROM seed_code_ok)
ON CONFLICT DO NOTHING;

-- Technologies: every code for every player.
INSERT INTO technology (player_id, code, level)
SELECT p.id, t.code, (abs(hashtext(p.id::text || t.code)) % 20)
FROM seed_player p
CROSS JOIN (VALUES ('architecture'), ('replication_catalyst'), ('outpost_logistics'), ('outpost_expansion'),
  ('photovoltaic_optimization'), ('ballistic_alloys'), ('organic_plating'), ('tactical_propulsion'), ('advanced_recycling'),
  ('agronomy'), ('storage_compression'), ('plasma_containment'), ('fortification'), ('espionage'), ('detection'), ('rationing'), ('field_rations')) AS t(code)
WHERE t.code NOT IN (SELECT code FROM seed_code_since) OR t.code IN (SELECT code FROM seed_code_ok)
ON CONFLICT DO NOTHING;

-- Troops: six stacks per city.
INSERT INTO troop (code, player_id, cell_id, count)
SELECT t.code, s.player_id, s.cell_id, 1 + abs(hashtext(s.cell_id::text || t.code)) % 500
FROM seed_city_cell s
CROSS JOIN (VALUES ('explorer'), ('settler'), ('light_transporter'), ('legionnaire'), ('interceptor'), ('shock_trooper')) AS t(code);

-- Queues: one building upgrade, one research and one recruitment in a city out of four.
\if :has_building_queue
INSERT INTO building_upgrade_queue (city_id, building_code)
SELECT c.id, 'research_lab' FROM city c JOIN seed_city_cell s ON s.cell_id = c.cell_id WHERE s.k = 1 AND s.n % 4 = 0;
\endif
\if :has_research_queue
INSERT INTO technology_research_queue (player_id, city_id, technology_code)
SELECT c.player_id, c.id, 'espionage' FROM city c JOIN seed_city_cell s ON s.cell_id = c.cell_id WHERE s.k = 1 AND s.n % 4 = 1;
\endif
\if :has_recruit_queue
INSERT INTO troop_recruit_queue (player_id, city_id, troop_code, count)
SELECT c.player_id, c.id, 'legionnaire', 25 FROM city c JOIN seed_city_cell s ON s.cell_id = c.cell_id WHERE s.k = 1 AND s.n % 4 = 2;
\endif

-- Outposts: one per player, on a free cell of the odd rows.
\if :has_outpost
INSERT INTO outpost (player_id, cell_id, type)
SELECT p.id, c.id, (ARRAY['plastic', 'mushroom', 'plasma'])[1 + (p.n % 3)::int]
FROM seed_player p
JOIN cell c ON c.x = 2 + ((p.n - 1) % 79) * 2 AND c.y = 2 + ((p.n - 1) / 79) * 2;
\endif

-- Movements in flight: one player in ten has an attack on its way.
\if :has_movement
INSERT INTO movement (player_id, action, origin_x, origin_y, destination_x, destination_y, started_at, arrive_at)
SELECT s.player_id, 'attack', s.x, s.y, s.x + 1, s.y + 1, now(), now() + interval '2 hours'
FROM seed_city_cell s WHERE s.k = 1 AND s.n % 10 = 0;
\endif

-- Reports: battle reports with their troop lines, half of them read.
INSERT INTO report (type, player_id, origin_x, origin_y, destination_x, destination_y, recorded_at, was_read)
SELECT 'battle', p.id, (r % 160) + 1, (r * 7 % 160) + 1, (r * 3 % 160) + 1, (r * 11 % 160) + 1,
  now() - make_interval(mins => r * 13), r % 2 = 0
FROM seed_player p
CROSS JOIN generate_series(1, :reports_per_player) AS r;

\if :has_report_troop
INSERT INTO report_troop (report_id, code, count)
SELECT r.id, t.code, 1 + abs(hashtext(r.id::text || t.code)) % 200
FROM report r
CROSS JOIN (VALUES ('legionnaire'), ('interceptor')) AS t(code);
\endif

-- World events: finished, active and scheduled, with participants.
\if :has_world_event
INSERT INTO world_event (kind, code, status, source, announce_at, starts_at, ends_at, region_x, region_y, region_radius)
SELECT
  (ARRAY['horde', 'environment', 'environment', 'opportunity', 'opportunity'])[1 + (n % 5)],
  (ARRAY['ash_night', 'radioactive_storm', 'mist', 'merchant_caravan', 'crashed_convoy'])[1 + (n % 5)],
  CASE WHEN n <= 30 THEN 'finished' WHEN n <= 33 THEN 'active' ELSE 'scheduled' END,
  'scheduler',
  now() + make_interval(days => n - 33) - interval '1 day',
  now() + make_interval(days => n - 33),
  now() + make_interval(days => n - 33) + interval '6 hours',
  (n * 17 % 160) + 1, (n * 29 % 160) + 1, 12
FROM generate_series(1, 40) AS n;
\if :has_participant
INSERT INTO world_event_participant (world_event_id, player_id, score)
SELECT e.id, p.id, abs(hashtext(e.id::text || p.id::text)) % 1000
FROM world_event e
JOIN seed_player p ON p.n % 4 = 0
WHERE e.status IN ('finished', 'active');
\endif
\endif

COMMIT;
ANALYZE;
