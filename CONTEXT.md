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
A private message with a subject, sent by one Player to another.
_Avoid_: mail item, email, DM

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
The ordered line of Objectives that teaches a new Player the game, one step at a time (FR « Guide »).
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

**Counter**:
A per-Player cumulative total of a game fact (buildings finished, attacks won…), the input of Objectives and Achievements. Never decreases.
_Avoid_: stat, metric (a metric is read from the current state)

**Title**:
A cosmetic label a Player may display, unlocked by the gold tier of an Achievement.
_Avoid_: rank (rankings are slice 034), badge
