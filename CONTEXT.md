# Eoneom

A post-collapse strategy game of cities, troops, and world cells.

## Language

**Faction**:
A closed affiliation. Some Factions are Playable. A Player belongs to exactly one Faction, assigned at creation and never changed.
_Avoid_: alliance, guild, clan, race, team

**Playable**:
A Faction a commander may choose at signup.
_Avoid_: selectable, choosable

**Player**:
A named commander who belongs to exactly one Faction.
_Avoid_: user, account, character

**Session**:
A logged-in stay of a Player, opened by name and password and identified by a secret token; it ends on logout, after 30 days, or after 7 days without action. See [`specs/062`](specs/062-alpha-hardening/spec.md).
_Avoid_: login (the action), auth, connection (the WebSocket)

**System-controlled**:
A Player that cannot log in and is driven by the server controller. Assigned at creation and never changed.
_Avoid_: bot, NPC, AI, treating it as a separate type from Player

**Troop**:
A stack of a single unit type owned by a Player, stationed on a cell or a movement. Each unit type belongs to exactly one Faction.
_Avoid_: army

**Defense**:
A stack of a single fixed structure type owned by a Player, built in a city. It never moves and only fights when its city is attacked.
_Avoid_: building, troop, tower

**Letter**:
A private message with a subject, sent by one Player to another, or by the game itself (shown as « L'équipe d'Eoneom », no reply, no report; see [`specs/063`](specs/063-bug-reports/spec.md)).
_Avoid_: mail item, email, DM

**Report** (FR « rapport »):
A dated notice the game writes into one Player's inbox about something that happened to them: a battle, an arrival, a spy mission, a world event… It has one Report type and is read or unread. Read reports are deleted after 30 days.
_Avoid_: notification, message, log, letter (a Letter is 032's mail)

**Report type** (FR « type de rapport »):
The kind of a Report (`ReportType`: `battle`, `spy`, `exploration`…). The list shows it by its French label.
_Avoid_: category, kind (in UI copy)

**Headline** (FR « titre du rapport »):
The one French sentence at the top of a Report detail. It says what happened, where, and how it ended for the reader. It is built on the web from the report's data (075).
_Avoid_: title (the panel title is « Rapport »), summary, subject

**Key facts** (FR « l'essentiel »):
The two to six labelled lines under the Headline, such as « Vos troupes », « Butin » or « Cible ». Everything else is in the details.
_Avoid_: stats, summary, highlights

**Report outcome** (`ReportOutcome`):
How a battle or spy mission ended for the reader: `victory`, `defeat`, `draw` (battle) or `success`, `failure`, `cancelled` (spy). It is computed by one core rule and shown as a word in the list (« Victoire », « Échec »).
_Avoid_: result (the winner side is `winner`), status

**Unread first** (FR « non lus d'abord »):
The inbox order: unread Reports newest first, then read ones newest first, each group under its heading.
_Avoid_: unread filter (« Non lus » is a separate filter), priority inbox

**Alliance**:
A named group of Players of the same Faction who coordinate. A Player belongs to at most one Alliance.
_Avoid_: guild, clan, team, faction

**Reinforcement**:
Combat troops a Player stations in an allied Player's city.
_Avoid_: support, garrison (the garrison is the host's own troops)

**Chat channel**:
A real-time conversation shared by a set of Players (global, faction, alliance).
_Avoid_: room, lobby

**Role**:
A job a unit type performs. Several unit types, each belonging to one Faction, can share a Role.
_Avoid_: class, archetype, template, kind, job

**Water**:
The currency resource (FR *eau pure*), produced by a city's water purifier and stored without limit in cities only. Players trade it for plastic, mushroom and plasma on their Faction's exchange.
_Avoid_: money, gold, credits, coins

**Order**:
A limit offer to buy or sell whole lots of plastic, mushroom or plasma for Water on the Faction's exchange, placed from a city with a trading post. Its resources and carriers stay reserved until it is filled, cancelled or expires; each fill between two Orders is a trade.
_Avoid_: offer, bid, ask, listing

**Wreckage**:
Resources (FR *épaves*) left on a cell by the troops and defenses destroyed in battles there. They stay until someone collects them, and only Players who have seen them know they are there.
_Avoid_: debris, ruins (a terrain type), loot, scrap

**Profile**:
The public page of a Player (FR *profil*): identity, achievements and battle record. It never shows what the Player owns.
_Avoid_: account, user page, card

**Battle record**:
A Player's battle counters (FR *palmarès*): attacks won, lost and drawn, defenses held and lost, units destroyed and lost, and the biggest battle.
_Avoid_: stats, history, score

**Objective**:
Something the game asks a Player to achieve, tracked by the server: a Guide step, a Task, a Story quest or a world event reward to collect. Completed Objectives are claimed for their reward.
_Avoid_: mission, goal, challenge

**Guide**:
The ordered line of Objectives that teaches a new Player the game, one step at a time (FR « Guide »). Not the Tutorial, which only shows where things are on screen: see Tutorial.
_Avoid_: tutorial, onboarding

**Achievement**:
A permanent, dated distinction earned automatically when a Counter reaches a threshold, in tiers bronze, silver, gold (FR « Succès »). Some are private.
_Avoid_: trophy, badge (the badge is only its picture), medal

**Task**:
A daily or weekly Objective drawn for one Player among what they can currently do (FR « Tâche »).
_Avoid_: daily, chore, bounty

**Story quest**:
An Objective that is one step of an authored story chain found through exploration (FR « Quête »).
_Avoid_: mission, adventure

**Objective target**:
A building or technology at a level that an Objective's condition names, sent with the Objective and shown as a link to its catalogue detail (FR « cible », caption « À atteindre », slice 078).
_Avoid_: requirement (the catalogue requirements of slice 014), goal, AI goal

**Batch**:
One recruitment or fortification request: one unit or defense type and a count (FR « recrutement », « fortification »). It is started directly or from the queue, its units appear one by one, and it notifies once when its last unit is done (slice 078).
_Avoid_: order (an Order is an exchange offer), queue item (only while it waits), wave

**Counter**:
A per-Player cumulative total of a game fact (buildings finished, attacks won…), the input of Objectives and Achievements. Never decreases.
_Avoid_: stat, metric (a metric is read from the current state)

**Title**:
A cosmetic label a Player may display, unlocked by the gold tier of an Achievement.
_Avoid_: rank (rankings are slice 034), badge

**Site** (FR « site d'intérêt »):
A remarkable place on a world cell (bunker, convoy, tower…) that troops can explore to trigger a Site event. A Site is **public** (visible to every Player, depletes after a few visits) or **private** (a trace or dig site visible to one Player only). See [`specs/049`](specs/049-exploration-sites-events/spec.md).
_Avoid_: point of interest, POI, dungeon, location (a location is a city or outpost)

**Expedition** (FR « expédition »):
An `explore` movement whose destination holds a Site visible to its owner, from departure until its Site event is resolved and the troops head home.
_Avoid_: adventure, quest, mission

**Site event** (FR « événement »):
The scene drawn when an Expedition arrives at a Site: a short text, 2–3 Choices and their weighted outcomes.
_Avoid_: encounter, random event (world events are a different thing, slice 053)

**Stance** (FR « consigne »):
The kind of a Choice — `bold` (« Audace »), `careful` (« Prudence ») or `leave` (« Se retirer ») — and the default the Player sets when sending an Expedition, applied when the choice times out.
_Avoid_: mode, difficulty

**Fragment** (FR « fragment »):
A piece of written lore (log, letter, label, transcript) collected through exploration and kept forever in the Player's Journal.
_Avoid_: card, collectible, clue item

**Journal**:
A Player's codex of Fragments, grouped into arcs. Private. It appears with the first Fragment (or the first « Chroniques du monde » entry) and shows only Discovered arcs, never a total (slice 059).
_Avoid_: codex (in UI copy), log, diary

**Discovered arc**:
An arc with at least one Fragment owned by the Player (or, for « Chroniques du monde », at least one unlocked entry). Only discovered arcs exist for the Player: undiscovered ones are never listed nor sent. See [`specs/059`](specs/059-journal-discovery/spec.md).
_Avoid_: unlocked arc, started arc

**Gap** (FR « lacune »):
A missing Fragment between two found ones (or before the first one), shown as « … » in the Journal, without title or count.
_Avoid_: missing slot, empty slot

**Story chain** (FR « récit »):
An authored sequence of Fragments where each Fragment reveals the private Site holding the next one; each chain leads to one Relic (slice 050).
_Avoid_: questline (quests are slice 052), storyline

**Relic** (FR « relique »):
A unique kind of object with powers, defined in content (`RelicCode`), of which a world holds a fixed number of Relic copies. See [`specs/050`](specs/050-relics/spec.md).
_Avoid_: artifact, item, treasure, wonder

**Relic copy** (FR « exemplaire »):
One of the 3 instances of a Relic in a world, unclaimed or held in one city of one Player.
_Avoid_: instance (in UI), token

**Reliquary** (FR « Reliquaire »):
The city building that rebuilds Relics, studies their unknown powers and protects the Relics held in its city against theft.
_Avoid_: vault, museum, temple

**Agrandissement** (`city_extension`):
A city's structural construction: each level adds 50 to the city's Building level cap, up to level 6. Outside the cap itself, not a building level. See [`specs/074`](specs/074-city-extension/spec.md).
_Avoid_: expansion, extension building

**Building level cap** (FR « plafond de niveaux »):
The most building levels a city may hold: 150 plus 50 per Agrandissement level. The Enceinte, the Agrandissement and Surélévation levels are outside it.
_Avoid_: max buildings, city size

**Dormant** (FR « en sommeil »):
A Relic copy whose powers do not work until something awakens it; also the state of a former Guild member's exclusives, which exist but give no effect and cannot be built, recruited or upgraded (slice 056).
_Avoid_: inactive, locked, disabled

**World event** (FR « événement »):
A dated happening the server runs for the whole world (horde, environmental, opportunity, story), announced ahead of time. Not to be confused with the internal domain events of the event bus. See [`specs/053`](specs/053-world-events/spec.md).
_Avoid_: event (alone), season, incident

**Horde** (FR « horde »):
A Liturgie des cendres attack force created by a world event for one Wave against one human city; it never captures a city and vanishes after its battle.
_Avoid_: raid, army, invasion

**Wave** (FR « vague »):
One round of a Horde world event: every human city is attacked once, at about the same time.
_Avoid_: round (a battle round is slice 024), assault

**Region** (FR « région »):
The organic, lobed patch of the map affected by an environmental world event (a square before the outline update of slice 053). Since slice 071 the region of every environmental event drifts (storm, mist and, since slice 076, the Embellies): its effects apply to the cells it covers at each instant, except inside a Trouée.
_Avoid_: zone, area, sector, territory

**Drift** (FR « dérive »):
The motion of an environmental event (storm, mist, Embellie): heading, speed, sway. See [`specs/071`](specs/071-drifting-weather/spec.md).
_Avoid_: « déplacement » (used for troop movements)

**Embellie** (FR « embellie »):
A favourable environmental world event: « Pluie fertile » (mushroom and water), « Ciel dégagé » (plasma and solar energy) or « Vent porteur » (plastic and faster movements). It drifts like a storm. See [`specs/076`](specs/076-favourable-weather-and-seeding/spec.md).
_Avoid_: buff, bonus event, good weather

**Polarity** (FR « polarité »):
Whether an environmental world event hurts (`harmful`: storm, mist) or helps (`favourable`: the Embellies). A constant, never stored; the concurrency rules count each polarity.
_Avoid_: alignment, sign

**Coupole antiradiations** (code `radiation_dome`):
The city building that softens a storm over its city: the storm multiplier is 0.70 + 0.04 × level (max level 5). No effect on mist or movements.
_Avoid_: shield, dome (alone), bunker

**Météorologie** (code `meteorology`):
The technology that unlocks the Ensemencement: radius 1 at level 1, 2 from level 2, cost −25 % at level 3 (max level 3).
_Avoid_: weather control, climatology

**Ensemencement** (FR « ensemencement »):
The action of a Player, from one of their cities, that opens a Trouée in a storm or a mist over one of their or an ally's settlements, for one game hour of that place's base production. At most 3 per Player and event.
_Avoid_: seeding (in UI text), cloud busting, spell

**Trouée** (FR « trouée »):
A fixed Manhattan disc of cells, centred on the target's Seat, where every effect of one storm or mist is lifted until the cloud has left the target (8 game hours at most). Public on the map.
_Avoid_: hole, gap, clearing (in UI text), safe zone

**Track** (FR « trajectoire »):
The line a drifting cloud's centre follows from its Start centre to where it will be at the event's end.
_Avoid_: « chemin » (used for movement paths)

**Start centre** (FR « centre de départ »):
The stored region centre of a drifting event: where the cloud sits while announced and where it starts moving.

**Heart** (FR « cœur »):
The point the scheduler wants a drifting cloud to pass over at mid-event: the old region centre, chosen by slice 053's settlement rule. Not stored.

**Caravan** (FR « caravane marchande »):
A world event that buys one resource for Water at a premium from any Player who brings it with carriers.
_Avoid_: merchant, market maker, shop

**Announcement** (FR « annonce »):
A system message posted by the server in the global Chat channel about a world event.
_Avoid_: broadcast, notification, alert

**Terrain** (FR « terrain »):
The landscape of a cell (plain, marsh, desert, hills, megacity…), one of the ids of [`specs/055`](specs/055-world-generation/spec.md) §2. It sets the cell's coefficients, movement cost, settling rules and the defender's ground in battle.
_Avoid_: cell type, biome (in UI copy), tile

**Altitude** (FR « altitude »):
The 0–255 height of a cell; today's sea level is 72 (the old world's was 64). Shown as a band: « Basse », « Moyenne », « Haute ».
_Avoid_: elevation, height (in UI copy)

**Feature** (FR « élément »):
A mark drawn over a cell's Terrain: river, dry riverbed, old road, bridge, dam, underground.
_Avoid_: decoration, overlay, modifier

**Livable** (FR « habitable »):
A cell where a city may be founded and where players spawn: any Terrain but sea, lake, peak, mountain and drowned city.
_Avoid_: settleable, buildable

**Path** (FR « itinéraire »):
The ordered cells a movement crosses, the fastest route computed by the server when it starts; its cost is the movement's distance.
_Avoid_: trajectory, line

**World seed** (FR « graine du monde »):
The integer that makes a world generation reproducible, stored with the generator version.
_Avoid_: map seed, random seed

**Guild** (FR « guilde »):
A profession a Player chooses (Bâtisseurs, Savants…). It gives a passive bonus, exclusives, a fading Boost and access to its Guild board. A Player belongs to at most one Guild. Not a team: members do not share chat, resources or vision. See [`specs/056`](specs/056-guilds/spec.md).
_Avoid_: alliance, clan, order (as a team)

**Guild board** (FR « tableau de guilde »):
Per Guild and Faction, the list of paid Jobs posted by any Player of that Faction and taken by a member of that Guild.
_Avoid_: market, quest board, bounty board

**Job** (FR « commande »):
One Guild board entry: a service, its parameters, a Water reward held in escrow, a deadline.
_Avoid_: quest, mission, contract, task (a task is an Objective)

**Boost** (FR « élan »):
A Guild's temporary empire-wide bonus, bought in steps with Water, losing one step per day at 04:00.
_Avoid_: buff, power-up

**World** (FR « monde »):
The full-screen world map behind every panel of the game screen. See [`specs/057`](specs/057-game-shell/spec.md).
_Avoid_: background, desktop, map page

**Main panel** (FR « panneau principal »):
The framed panel showing one screen (Bâtiments, Bourse, Rapports…) over the World. One at a time.
_Avoid_: page, window, modal

**Detail panel** (FR « panneau de détail »):
The framed panel next to the Main panel showing one selected item (a building, a report, a cell, a movement).
_Avoid_: drawer, sidebar, popup

**HUD**:
The bar across the top of the game screen: location switcher, resources, world event and guild badges, incoming attacks, clock, Player menu.
_Avoid_: header, toolbar

**Dock**:
The vertical icon bar on the left of the game screen.
_Avoid_: menu, sidebar, navbar

**Dock group**:
One of « Ville », « Suivi » and « Monde »: a run of Dock entries between separators. See [`specs/066`](specs/066-first-steps/spec.md).
_Avoid_: section, category, tab

**Revealed entry** (FR « entrée révélée »):
A Dock entry whose unlock condition has held at least once for the Player; it stays in the Dock for good. A hidden entry is still reachable by its URL, only its icon is missing.
_Avoid_: unlocked screen, locked entry (nothing is locked)

**« Nouveau » tag**:
The mark on a Revealed entry the Player has not opened yet. It goes away the first time its screen opens, whatever the way in.
_Avoid_: badge (a badge is a counter), notification, unread

**Player menu** (FR « menu du joueur »):
The HUD menu after the clock holding Profil, Revoir le tutoriel, Console opérateur (admins only) and Se déconnecter.
_Avoid_: account menu, settings, user dropdown

**Tutorial** (FR « Premiers pas »):
The six-bubble walk through the interface shown once at a new Player's first launch, skippable at every step and replayable from the Player menu. It teaches where things are; the Guide teaches what to do, and the Tutorial hands over to it.
_Avoid_: guide, onboarding, intro

**Radio message** (FR « message radio »):
An alert or confirmation shown as an intercepted radio transmission on a channel (ALERTE, RAPPORT, CHANTIER, MONDE, GUILDE, INFO). Replaces toasts.
_Avoid_: toast, notification, popup

**Route** (FR « route »):
A recurring transport a Player sets up once: origin, destination (own city or outpost, or an ally's city), Assigned carriers, an amount and a Reserve per resource, and a departure rule (every X, or when a threshold holds). It leaves on its own until paused or deleted. See [`specs/061`](specs/061-resource-routes/spec.md).
_Avoid_: trade route, supply line, automation, path (a path is the cells a movement crosses)

**Trip** (FR « convoi de route »):
One transport movement sent by a Route, flagged with it; its carriers come home empty unless overflow rides back.
_Avoid_: run, delivery (a delivery is what an ally receives), convoy (alone: an exchange convoy)

**Reserve** (FR « réserve »):
The minimum stock of a resource a Route never takes from its origin.
_Avoid_: floor, minimum, buffer

**Assigned carriers** (FR « transporteurs affectés »):
Carriers reserved for a Route: they stay in the origin garrison and defend it, but no other movement, Order or Route can use them.
_Avoid_: dedicated troops, locked carriers

**Terraforming** (FR « terraformation »):
Permanently raising a cell's resource coefficients (plastic, mushroom, water, solar) through Projects in a city or Outpost improvements; the Terrain itself never changes. See [`specs/060`](specs/060-terraforming/spec.md).
_Avoid_: reclamation, landscaping, terrain change

**Base coefficient** (FR « coefficient du terrain »):
A cell's coefficient as generated from its Terrain (slice 055), before any Improvement.
_Avoid_: raw coefficient, natural value

**Improvement** (FR « aménagement »):
The bonus a cell carries for one resource, in hundredths, kept with the cell whoever settles on it; effective coefficient = `min(3.5, base + bonus)`.
_Avoid_: upgrade, buff, enhancement

**Project** (FR « chantier de terraformation »):
One run of a Tier on a city track of the Station de terraformation: fixed gain, fixed cost, 24 h; repeatable, one at a time per city.
_Avoid_: job (a job is a Guild board entry), task (a task is an Objective), construction

**Tier** (FR « Petit chantier », « Chantier », « Grand chantier »):
One of the three repeatable runs of a track, unlocked at station levels 1, 4 and 8; a better Tier gains faster for a higher cost per point.
_Avoid_: level, grade, rank

**Outpost improvement** (FR « aménagement d'avant-poste »):
A run on a permanent outpost's plastic or mushroom, whose materials travel from a city in a `terraform` convoy; the work starts on arrival.
_Avoid_: outpost project, outpost upgrade

**AI goal**:
A target a System-controlled Player works toward (« Fonder une 2e ville », « Équiper les avant-postes »…), with a priority from its personality and a status (active, saving, blocked, done). See [`specs/058`](specs/058-smarter-ai-players/spec.md).
_Avoid_: objective (an Objective is a quest of 052), task, intent

**Requirement chain**:
The ordered missing levels (buildings, technologies) that unlock an AI goal's target, computed from the requirement tables of 014; one level per step.
_Avoid_: tech tree, path

**Pacing target**:
The size a System-controlled Player aims for (cities, outposts, building levels, army power), derived from the strongest human Player by ranking score, or a fixed early-game reference without humans.
_Avoid_: difficulty, level cap

**Deficit**:
A resource the empire produces less of than its AI goals need over the next 6 game hours; its weight drives producers, warehouses and outpost placement.
_Avoid_: shortage (fine in French copy), need

**Abandon** (outpost; FR « Abandonner l'avant-poste »):
Giving up an outpost: its troops go home to the nearest city, its stock is lost, the cell becomes free. Open to every Player.
_Avoid_: delete, destroy, raze

**Bug report** (FR « Rapport de bug »):
A Player's description of a problem plus its technical context (page, game version, browser, screen, recent client errors), with a status (`open`, `closed`) and, once closed, an Outcome. Sent from the HUD, handled in the operator console. See [`specs/063`](specs/063-bug-reports/spec.md).
_Avoid_: ticket, issue (the Outcome is the « Issue » in French), feedback

**Outcome** (bug report; FR « Issue »):
How the operator closed a Bug report: `fixed` (« Corrigé »), `not_a_bug` (« Pas un bug »), `duplicate` (« Déjà signalé »), `cannot_reproduce` (« Impossible à reproduire »), `wont_fix` (« Ne sera pas corrigé »). The Player learns it by a Letter from the game.
_Avoid_: resolution, verdict, status (the status is open or closed)

**Fog** (FR « brouillard »):
What a Player does not know of the map. A viewer's knowledge is their own map joined with their current Alliance members' maps; System-controlled Players ignore the Fog. See [`specs/064`](specs/064-fog-and-reconnaissance/spec.md).
_Avoid_: fog of war (« brouillard de guerre »), darkness, unexplored

**Inconnu**:
A cell neither the Player nor their Alliance has ever seen: only its place shows, under parchment.
_Avoid_: unexplored, hidden, black

**Cartographié**:
A cell seen at least once: Terrain, coefficients and public Sites are known; settlements show as last seen (« vue il y a 3 j »).
_Avoid_: « exploré » in UI copy, discovered, explored

**En vue**:
A Cartographié cell inside the current Vision of the Player or an ally: everything on it is live, foreign field stacks and movements included.
_Avoid_: visible (alone), lit, revealed

**Vision** (FR « champ de vision »):
The Manhattan disc around a vision source whose cells are En vue: radius 3 around a city, 2 around an outpost, 1 around a Reconnaissance or a Field post with a scout (0 without one).
_Avoid_: sight range, line of sight, radar

**Reveal** (FR « révéler »):
Making cells Cartographié and refreshing their Sightings. Every source of knowledge (signup, settling, outposts, explore, spying, battles, expeditions, Relics, Guild jobs) goes through the one reveal command.
_Avoid_: discover, uncover, explore (an explore is a movement)

**Reconnaissance** (FR « reconnaissance »):
A party of scouts staying on a cell after an explore, for 24 h that « Prolonger » renews: a field stack with a Vision of its own, counted in the movement cap. Stored as a field post of kind `reconnaissance`.
_Avoid_: sentinel (« sentinelle » is a unit name), camp, watch post

**Hop** (FR « avancée »):
An explore sent from a Reconnaissance (« Avancer vers… »); its return trip goes to the nearest own settlement.
_Avoid_: jump, chain explore

**Sighting** (FR « relevé »):
A per-Player snapshot of a cell's settlements when it was last seen; what a Cartographié cell shows until it comes back En vue.
_Avoid_: scan, intel (« renseignement » is the spy report), memory

**Premier contact**:
The first time a Player sees any settlement of another Player; it sends a « Premier contact » report.
_Avoid_: encounter, discovery, meeting

**Territory** (FR « territoire »):
The cells a Player claims through their cities and permanent outposts. Nobody but the owner may set up a camp, an outpost or a city on it (allies and System-controlled Players included); every other movement goes anywhere. See [`specs/065`](specs/065-territory/spec.md).
_Avoid_: zone, border (a border is only the drawn edge), influence, domain

**Claim radius** (FR « rayon de territoire »):
The Manhattan distance a settlement claims around its cell: 3 for a city (25 cells), 1 for a permanent outpost (5 cells). A temporary camp has none: it claims nothing, not even its own cell.
_Avoid_: range, reach, influence radius

**Claimed cell** (FR « case revendiquée »):
A cell of someone's Territory: one row of `territory_cell`. A cell already claimed stays with its owner; a new settlement claims only free cells.
_Avoid_: owned cell, controlled cell

**Seat** (FR « siège »):
The cell a city or permanent outpost stands on. It always belongs to that settlement's Territory.
_Avoid_: centre, capital, home cell

**Claim time** (`claimed_since`):
When a city or permanent outpost started claiming: its founding, or the moment a camp was made permanent. Settlements never change hands (Occupation). The oldest claim keeps a cell covered by several settlements. Null for a temporary camp.
_Avoid_: founding date (a camp made permanent claims later than it was set up)

**Passage** (FR « passage »):
An attack or spy movement of another Player whose path crosses a Territory.
_Avoid_: incursion, intrusion, trespass

**Passage alert** (FR « alerte de passage »):
The report and ALERTE radio message the Territory owner (Détection ≥ 1) gets when a Passage enters their land: the mover, the action, the time and « Voir sur la carte ». Never for allies, hordes, concealed attacks or movements aimed at the owner.
_Avoid_: incoming attack (that is slice 030's warning for movements aimed at the owner), intrusion warning

**Halte** (FR « halte »):
Stopping an own movement where it is: its troops become a Field post on the last free cell they entered, keeping their cargo, or join the garrison when that cell is an own settlement. See [`specs/068`](specs/068-halt-and-interception/spec.md).
_Avoid_: annuler, cancel (troops do not go back in time)

**Redirection** (FR « Modifier »):
A new destination and/or order for an own movement under way. The movement keeps its row, id and movement slot; a new Leg starts from its current cell after a Regrouping.
_Avoid_: reroute, cancel and resend

**Leg** (FR « tronçon »):
The part of a movement's journey timed from one anchor: its departure, a Redirection or the end of a field battle delay. Positions and entry times always read the movement timeline from the current anchor.
_Avoid_: segment, stage

**Regrouping** (FR « regroupement »):
The pause before a redirected movement sets off again (30 s before game time scaling).
_Avoid_: cooldown, delay (a delay follows a field battle)

**Field post** (FR « poste »):
A Player's troops kept on a field cell on purpose: a Reconnaissance or a Halte. One per Player and cell, it holds one movement slot and lasts 24 h unless « Prolonger » renews it. With a scout it is a Vision source of radius 1, else of its own cell.
_Avoid_: camp (a camp is an outpost), garrison, stack (alone)

**Stance** (FR « posture »):
What a Field post does: `hold` (« En halte » / « En reconnaissance »), `ambush` (« En embuscade ») or `intercept` (« En interception »: waiting for one target).
_Avoid_: mode, order

**Resume order** (FR « ordre suspendu »):
The destination and order a halted movement had, kept on its Field post for « Reprendre ».
_Avoid_: saved order, queued order

**Interception** (FR « interception »):
Troops sent to wait on a cell of a visible hostile movement's path and fight it there when it enters the cell.
_Avoid_: intercepteur for the interceptor (it is a combat unit name), patrol

**Meeting cell** (FR « case de rencontre »):
The cell an Interception waits on: the first cell of the target's path the interceptor reaches before the target, computed by the server.
_Avoid_: rendezvous, intercept point

**Embuscade** (FR « embuscade »):
A Field post that attacks every hostile movement entering its cell. Hidden from sightings below Détection 3, except on the viewer's or an ally's Territory.
_Avoid_: trap, patrouille

**Encounter** (FR « accrochage »):
A field battle between a Field post (the attacker) and a movement entering its cell. The movement's survivors carry on after a delay; a movement wiped out loses its cargo to the post, the rest left as wreckage.
_Avoid_: skirmish, clash, Premier contact (that is the first sighting of a settlement)

**Stationing alert** (FR « alerte de stationnement »):
The report, WebSocket event and ALERTE radio message a Territory owner gets when another Player's Field post appears on their land, whatever their Détection. Never for allies or System-controlled owners.
_Avoid_: Passage alert (that is for movements crossing the land), intrusion warning

**Occupation** (FR « occupation »):
A hostile army holding a city or a permanent outpost after a won « Occuper » attack. The place keeps its Owner; nothing changes hands.
_Avoid_: capture, prise, conquête, annexion, vassal

**Occupier** (FR « occupant »):
The Player whose garrison holds an occupied place.

**Owner** (FR « propriétaire »):
The Player who owns the place, occupied or not. Never changes.

**Occupation garrison** (FR « garnison d'occupation »):
The Occupier's troops stationed on the occupied place, with their allies' reinforcements. Its last combat unit leaving ends the Occupation.

**Attack mode** (FR « mode d'attaque »):
« Piller » (the default) or « Occuper », chosen when attacking a city or a permanent outpost. A raid win sends every survivor home with the loot; an occupy win starts an Occupation.

**Milice** (FR « milice »):
A settlement's civil defense: militia units derived from its Development (a flat number for a permanent outpost), fighting in every defense of the place and regrowing over 6 h. It is not a troop: it never moves, costs nothing and cannot be recruited.
_Avoid_: garde civile

**Development** (FR « développement »):
A city's building points (034), from which its full Milice is derived.

**Tribute** (FR « tribut »):
The share of an occupied place's production set aside for the Occupier, held as a tribute stock (capped at 24 h) until carriers of the garrison haul it away.

**Tribute policy** (FR « politique de tribut »):
« Légère », « Normale » or « Lourde »: the share taken, and how fast it angers the population.

**Résistance** (FR « résistance »):
The gauge, 0 to 100, of an occupied population's hostility. At 100 the Révolte starts by itself.
_Avoid_: loyauté, moral

**Required garrison** (FR « garnison requise »):
The garrison power that keeps the Résistance from rising faster: the full Milice's power. Coverage is the garrison's power over it.

**Sabotage** (FR « sabotage »):
The hourly combat-unit losses the Résistance inflicts on an Occupation garrison; carriers are spared.

**Révolte** (FR « révolte »):
The battle between the insurgents (boosted Milice and hidden units) and the Occupation garrison, launched by the Owner or by a full gauge.

**Libération** (FR « libération »):
An attack by the Owner, their allies or another Player of their faction on an Occupation garrison, fought as a Révolte with outside help; also the end of an Occupation that frees the place.

**Répit** (FR « répit »):
The 24 h after an Occupation ends during which the place cannot be occupied. Raids stay allowed.
_Avoid_: siège (not a mechanic)

The 024 field-cell « occupy » outcome (attacker survivors staying on a field cell) is not an Occupation: it is a Field post (068).

**Upkeep** (FR « entretien »):
The mushroom a Player's troops consume per game hour: 1 % of each unit's resource value, less reductions. The Player's cities pay it in proportion to their mushroom production; outposts never pay. Charged every game minute, from 72 real hours after the Player's arrival (display only before).
_Avoid_: maintenance, wages, salary, food cost

**Upkeep share** (FR « part d'entretien »):
The part of the Player's Upkeep one city pays, shown as « Entretien des troupes : −X/h » next to that city's mushroom production.
_Avoid_: city upkeep, local cost

**En ville / En campagne**:
The two upkeep positions of a troop. « En ville »: stationed in a city, in its owner's garrison or as an allied Reinforcement; the Réfectoire applies. « En campagne »: everywhere else (outposts, Field posts, movements, Occupation garrisons, and the owner's troops in a city someone else occupies); Vivres de campagne applies.
_Avoid_: garrison (alone: the host's own troops), field (alone: a Field post or field battle)

**Coverage** (upkeep, FR « couverture »):
The share of the Upkeep owed over a game hour that the cities actually paid, 0 to 1. Below 1 only in Shortage. Not the Occupation garrison's power over its Required garrison.
_Avoid_: ratio, supply level

**Shortage** (FR « pénurie de vivres »):
The state of a Player whose cities cannot pay the whole Upkeep: every city mushroom stock is empty and production does not cover it. It ends after a fully paid game hour.
_Avoid_: famine, starvation, debt

**Desertion** (FR « désertion »):
The loss of stationed units after 6 game hours of Shortage: `4 % × (1 − coverage)` of them per game hour, never from movements under way nor from a cell in battle. Not a battle loss.
_Avoid_: attrition (that is Sabotage), starvation deaths, disband

**Démobiliser**:
Disbanding free units of an own city or outpost garrison on purpose, with no refund. Refused during a battle on the cell and on an occupied place.
_Avoid_: dismiss, delete, release, kill

**Réfectoire** (`refectory`):
The city building that lowers the Upkeep of troops stationed in its city, allied Reinforcements included: divisor `1 + 0.08 × level`.
_Avoid_: canteen, mess hall, barracks (« Caserne d'élite » is a guild building)

**Rationnement** (`rationing`):
The Économie technology that lowers the Upkeep of every troop of the Player: divisor `1 + 0.05 × level`.

**Vivres de campagne** (`field_rations`):
The Économie technology that lowers the Upkeep of the Player's troops En campagne: divisor `1 + 0.05 × level`.
