# Slice 051 — Lore and story content pack (first release)

**Status**: Planned.

## Summary

The authored content that the exploration engine ([`049`](../049-exploration-sites-events/spec.md)) and the relic engine ([`050`](../050-relics/spec.md)) play. Size: **medium**, as decided in [`docs/richness-decisions.md`](../../docs/richness-decisions.md) (« Content for the first release »):

- a short **lore bible** for the « both layers » premise: pre-collapse **Halden laboratories** were studying **something older** — the buried remains of a forgotten civilisation, unearthed by the Collapse; relics mix human prototypes with that older technology, and the stories slowly reveal the link;
- **8 public site types** with names, descriptions and art briefs;
- **40 site events** (34 at sites, 6 « trouvailles » on plain explores) as outlines;
- **16 loose lore fragments** in two arcs;
- **6 relics** (Confédération, Symbiose, Bastion, Ash Liturgy flavours + 2 neutral) with powers, numbers, drawbacks and acquisition;
- **6 story chains** (5–7 fragments each) with the scene of each step;
- the **story quests** of [`052`](../052-quests-and-achievements/spec.md) for each chain and lore arc (`STORY_QUESTS`, 25 steps) and **5 story world events** (`STORY_EVENTS`, [`053`](../053-world-events/spec.md)) with their 5 shared « Chroniques du monde » entries;
- tone rules, length limits and a review checklist.

This spec gives **outlines**; the full French prose is written at implementation, in the data files of 049 / 050, and reviewed with the checklist below.

**Depends on**: [`049`](../049-exploration-sites-events/spec.md) (data schema, effects, site types, Journal), [`050`](../050-relics/spec.md) (relic schema, effect vocabulary and bounds), [`025`](../025-lawless-human-faction/spec.md) / [`036`](../036-faction-symbiosis/spec.md) / [`037`](../037-faction-bastion-order/spec.md) / [`039`](../039-confederation-identity/spec.md) (faction identities and unit codes), [`047`](../047-original-artwork/spec.md) (art conventions). Feeds [`052`](../052-quests-and-achievements/spec.md) (`STORY_QUESTS`, story quests) and [`053`](../053-world-events/spec.md) (`STORY_EVENTS`, story world events).

**Implementation order** (the seven richness slices, one migration each in this order): [`048`](../048-battle-wreckage/spec.md) (`00024_battle_wreckage`) → [`054`](../054-player-profiles/spec.md) (`00025_player_profiles`) → [`052`](../052-quests-and-achievements/spec.md) (`00026_objectives`) → [`049`](../049-exploration-sites-events/spec.md) (`00027_exploration_sites`) → [`050`](../050-relics/spec.md) (`00028_relics`) → **051** (content only, **no migration**) → [`053`](../053-world-events/spec.md) (`00029_world_events`). No hard dependency forces another order: every call from an earlier slice into a later one goes through a port bound to a no-op until the later slice ships. This pack comes after 049 (exploration schema), 050 (relic schema; chains reference `RelicCode`) and 052 (`StoryQuestDefinition`, the `story:*` metrics, the `#content/*` alias and the empty `#content/quests/story.ts` it replaces). It comes before 053, so `STORY_EVENTS` is written against the `StoryEventDefinition` shape of 053's spec, declared with this pack at `core/world-event/type/story-event.ts`; nothing reads it until 053 ships, and the `relic` story triggers fire only once 053 binds `WorldEventPort.triggerStory`. Site types, site events, trouvailles and loose fragments (§2–§4) need only 049's schema and may be written together with 049 if sites should go live earlier.

## Decisions (locked)

| Topic | Decision |
| --- | --- |
| **Premise** | « Both layers »: the Halden labs (human, pre-collapse) studied the **Substrat**, remains of an older civilisation the labs called **« les Dormeurs »**; a deep activation attempt at **Site Zéro** caused the Collapse. Never fully explained in the first release. |
| **Language** | French, vouvoiement towards the player (« vos éclaireurs »), in-world documents in their author's voice. |
| **Form** | Events: narrated scenes in the present tense. Fragments: found **documents** (logs, letters, labels, radio transcripts, psalms, inventories) with a source line. |
| **Size** | 40 events, 16 lore fragments, 6 chains × 5–7 fragments (38 chain fragments), 6 relics, 25 story quest steps, 5 story world events. |
| **Gating** | Three acts revealed by Journal progress (fragment and chain conditions of 049), see [Reveal schedule](#reveal-schedule). |
| **Faction balance** | One relic per playable faction flavour (Confédération, Symbiose, Bastion), one Ash Liturgy, two neutral (human prototype, older artefact); 3 rebuild + 3 excavation. A player's own faction chain weighs ×2 on `chain_start: 'any'`. |
| **Originality** | Content is original: it never names or imitates existing works, real brands, people, places or institutions. |

## 1. Lore bible

### The world in one paragraph

Long before the Collapse, the **Laboratoires Halden** — a consortium of research sites under military guard — dug ever deeper under the old world and found the **Substrat**: black, warm, faintly singing structures that no human had built. They gave its builders a name from a field joke, **« les Dormeurs »**, and began building prototypes around Substrat pieces: lenses that focused energy, polymers that grew, keys that "remembered". The **central inductors** that cities still use are their simplified heirs, and **plasma** is what leaks from Substrat principles. At **Site Zéro**, under the Combe-Noire, the labs tried to **wake** a large structure. The night it answered is **« l'Effondrement »**: quakes, fires that burned for months, plasma storms, the old world gone. The survivors built the factions; none of them knows the whole story.

### The two layers

| Layer | What it is | How it shows | First revealed |
| --- | --- | --- | --- |
| **Human** — Halden | Labs, guards, convoys, prototypes, the Collapse as an "accident" | Bunkers, towers, convoys, depots, lab terminals, personal letters | Act I |
| **Older** — Substrat / Dormeurs | Structures and artefacts older than any human city; not dead, only asleep | Black rock, glyphs, warm vents, things that sing or look back | Hinted in Act I, named in Act II, central in Act III |

The link: **every relic is a human prototype built around a piece of the Substrat**, except the Œil du Dormeur, which is a pure Substrat artefact.

### Factions in the lore

| Faction | Origin in the story | Tie to a relic |
| --- | --- | --- |
| **Confédération** | Rebuilt from the **Coopérative d'Orée**, civil logisticians who used Halden's **polymère vivant** (the source of its clean organo-synthetic look) | La Boussole-Mère — founder **Técla Orée** steered convoys with it |
| **Symbiose** | Descendants of lab workers fused with the **souche S-9**, a mycelium found growing on the Substrat | Le Cœur de Souche — the original strain capsule |
| **Ordre du Bastion** | Heirs of the **4e Régiment de garde**, which guarded Halden sites under the **Protocole Rempart** | La Clé du Protocole Rempart — commander **Aurèle Marchetti**'s command key |
| **Liturgie des cendres** | Born from survivors of the Site Zéro fires led by **Mère Ocre**; they worship the Dormeurs and call the ash their sleep | L'Encensoir de la Première Cendre |
| **Singularité** | (hint only) Machine minds descended from **VARGA-7**, the lab system built to read the glyphs; they still seek the Substrat | Guards the dig site of L'Œil du Dormeur |
| Neutral | Halden itself (Dr **Ilse Varga**, lead researcher) and the Dormeurs | Le Prisme Halden, L'Œil du Dormeur |

### In-world vocabulary

| Term (FR) | Meaning | Who says it |
| --- | --- | --- |
| « l'Effondrement » | The Collapse | Everyone |
| « avant » / « après » ; « An −3 », « An 0 », « An 41 » | Dating relative to the Collapse (present day ≈ An 60, never stated exactly) | Documents |
| « les Laboratoires Halden », « Halden-3 », « Halden-6 » | The consortium and its numbered sites | Lab documents |
| « le Substrat » | The buried older structures / material | Halden |
| « les Dormeurs » | Their unknown builders | Halden (ironic at first), then everyone |
| « Site Zéro », « la Combe-Noire » | The deep site where the Collapse began | Halden, Bastion |
| « la Première Cendre » | The ash of Site Zéro's fires | Ash Liturgy |
| « le sang du Dormeur » | Plasma | Ash Liturgy |
| « la souche », « S-9 » | The original mycelium | Halden, Symbiose |
| « le Protocole Rempart » | The guards' lockdown doctrine | Bastion |
| « polymère vivant » | Grown organo-synthetic material | Halden, Confédération |

### Reveal schedule

| Act | Gate (049 conditions) | What the player may learn | What stays unsaid |
| --- | --- | --- | --- |
| **I — « Les ruines »** | From the start | Halden existed, was large and guarded; strange prototypes; the Collapse began "somewhere deep" | That the Substrat is not human |
| **II — « Ce qu'ils étudiaient »** | ≥ 4 `labs` fragments or ≥ 2 steps of any chain (unlocks the `sleepers` arc and the Prisme chain at `labs` ≥ 2) | The labs found the Substrat; prototypes are built around pieces of it; the Dormeurs are a name, not a people they met | What happened at Site Zéro exactly |
| **III — « Ce qui dormait »** | ≥ 3 `sleepers` fragments (unlocks the Œil chain) or one completed chain | Site Zéro was an activation attempt; the Dormeurs may not be gone; the Œil is closed, not dead | Who the Dormeurs were; whether they wake (left to story world events, [`053`](../053-world-events/spec.md)) |

### Tone rules

| Rule | Detail |
| --- | --- |
| Sober and concrete | Short sentences, physical details (rust, dust, warm air, a smell), no grand narration. Horror is suggested, never gory. |
| Documents sound real | A label is terse, a letter is personal, a report is bureaucratic, a psalm is rhythmic. Each fragment has a believable author and date. |
| The player decides | Event text describes the situation; choices are actions, not feelings (« Forcer la porte blindée », not « Être courageux »). |
| Mystery is rationed | Never more than one new revelation per fragment. Prefer questions to answers. The word « Dormeurs » does not appear in Act I texts. |
| Factions are respected | No faction is the villain of a document; the Ash Liturgy is unsettling, not cartoonish. |
| No meta | No references to game mechanics in story text (« +500 plastique » belongs to the outcome line, not the prose); no winks at the player; no real-world names, brands or places. |
| Coordinates | Only chain fragments that reveal a site use `{x}`, `{y}`, `{direction}`, `{distance}` — inside a natural sentence (« Le relais se trouve à {distance} lieues {direction}, vers ({x}, {y}). »). |

### Length limits (enforced by 049's content tests)

| Text | Max characters | Target |
| --- | --- | --- |
| Event title | 50 | 2–5 words |
| Event scene | 450 | 2–4 sentences |
| Choice label | 40 | Imperative verb first |
| Choice hint | 90 | One line of risk or promise |
| Outcome text | 300 | 1–2 sentences, consequence first |
| Fragment title | 50 | The document's own title |
| Fragment source | 80 | « Carnet de route, T. Orée, An −2 » |
| Fragment text | 900 | ≈ 80–150 words |
| Relic flavour | 400 | 2–3 sentences |
| Power name / description | 40 / 200 | — |
| Power hint (« ??? ») | 160 | A quote from a fragment |

French typography: `« »` with non-breaking spaces, `’` or `'` consistently (pick `'` as the rest of the UI), thin no-break space before `; : ! ?` as in existing copy, numbers with non-breaking spaces (« 1 200 »).

## 2. Public site types

| Code | FR name | Description (one line, FR at implementation) | Art brief ([`047`](../047-original-artwork/spec.md) common rules) |
| --- | --- | --- | --- |
| `bunker` | « Bunker effondré » | A half-buried concrete shelter, a door still sealed | Concrete hatch in a ruined slope, rust streaks, faint light through a crack |
| `convoy` | « Convoi échoué » | Trucks stranded on an old road, containers stamped Halden | Three trucks jack-knifed on a broken highway, tarps flapping, no readable logo |
| `tower` | « Tour affaissée » | A leaning tower, antennas still on top | Tilted concrete tower with a broken antenna, dust haze, sodium dusk |
| `laboratory` | « Laboratoire scellé » | A clean white building, sealed doors, warning stripes | White lab wing half-swallowed by ruins, decontamination airlock glowing teal |
| `grove` | « Bosquet muté » | Trees fused with fungal growth, spores in the air | Twisted trees with shelf fungi and bioluminescent spores (Symbiose palette, not horror) |
| `depot` | « Dépôt militaire » | Fenced army cache, sandbags, mines | Olive hangars behind barbed wire, sandbags, stencil marks without text (Bastion palette) |
| `ash_altar` | « Autel des cendres » | Bells, ash bowls, chanting at dusk | Stone altar of fused scrap and bone, ash bowls, hanging bells, red ember light (Ash Liturgy palette) |
| `spring` | « Source souterraine » | Clean water rising from below, a faint glow at the bottom | Rocky basin with clear water and a soft plasma glow under the surface |

Private sites: trace sites use one shared art « Piste » (`/sites/trace.png`: a marked path in ruins, a chalk sign); dig sites « Site de fouille » (`/sites/dig.png`: a trench with tools and a black stone surface). Each trace site has its own **name** (chain tables below).

## 3. Site events (40)

Numbers are **tier-1 values** before the tier multiplier (049). Stances: **B** bold « Audace », **C** careful « Prudence », **L** leave « Se retirer ». Outcome weights in %. Every event's L choice is « Se retirer » → `nothing` (« Vos troupes rebroussent chemin. ») unless stated.

### Bunker (5)

| Id | Title | Premise | Choices | Outcome sketch |
| --- | --- | --- | --- | --- |
| `evt.bunker.01` | « La porte qui respire » | A blast door exhales warm air; something inside still runs | B « Forcer la porte blindée » (≥ 1 combat) · C « Passer par la gaine d'aération » · L | B: 50 % plastic 800–1 400 + mushroom 600–1 000 · 30 % loss 15 % + plastic 400 · 20 % `labs` fragment. C: 70 % plastic 300–600 · 30 % `labs` fragment |
| `evt.bunker.02` | « Les rations de l'An −1 » | A pantry of sealed rations, some cans swollen | B « Tout emporter » · C « Trier ce qui est sain » · L | B: 70 % mushroom 1 000–1 500 · 30 % mushroom 800 + loss 10 % (sickness). C: mushroom 500–800 |
| `evt.bunker.03` | « Le journal du gardien » | A skeleton in a chair, a notebook on its knees | C « Lire sur place » · B « Fouiller les niveaux inférieurs » · L | C: `labs` fragment. B: 60 % plasma 150–300 · 40 % loss 10 % + `deplete_site` (collapse) |
| `evt.bunker.04` | « Les occupants » | Ragged survivors hold the bunker and aim old rifles | B « Les déloger » · C « Négocier le passage » · L | B: skirmish 15 `penitent_horde` → win plastic 600–1 000 + mushroom 600–1 000, loss → survivors flee. C: recruits `scout` 2–5 + mushroom 200–400 |
| `evt.bunker.05` | « Le générateur » | A plasma generator still hums in the dark | B « Le démonter » · C « Siphonner le réservoir » · L | B: 75 % plasma 200–400 · 25 % loss 20 % (discharge). C: plasma 80–150 |

### Convoy (5)

| Id | Title | Premise | Choices | Outcome sketch |
| --- | --- | --- | --- | --- |
| `evt.convoy.01` | « Bordereaux Halden » | Containers with Halden manifests, one marked « instrument fragile » | C « Inventorier les caisses » · B « Forcer les conteneurs scellés » · L | C: 60 % `chain_start: any` · 40 % plastic 400–700. B: 60 % plastic 900–1 300 + plasma 100 · 40 % loss 10 % + plastic 500 |
| `evt.convoy.02` | « Les pillards du gué » | Scavengers wait at the ford, too many to ignore | B « Charger » · C « Contourner par la rive » · L | B: skirmish 20 `penitent_horde`, strategy `opening_strike` → win plastic 700–1 100 + recruits `carrier` 1–2; loss nothing more. C: `delay` 20 min + plastic 200–400 |
| `evt.convoy.03` | « La citerne » | An intact water tanker, its axle cracked | C « Remplir les bidons » · B « Remorquer la citerne » (≥ 2 carriers) · L | C: water 40–80. B: 70 % water 90–120 · 30 % nothing (axle breaks) |
| `evt.convoy.04` | « Le chauffeur » | A dying driver asks you to deliver a message | C « L'écouter jusqu'au bout » · B « Prendre la cargaison » · L | C: `labs` fragment + water 20. B: plastic 600–900 |
| `evt.convoy.05` | « Pièces détachées » | Engines and cables worth salvaging | C « Démonter proprement » (≥ 1 salvager for the better outcome) · B « Tout arracher » · L | C: plastic 500–800 (with salvager 700–1 000). B: 75 % plastic 900–1 300 · 25 % loss 10 % |

### Tower (4)

| Id | Title | Premise | Choices | Outcome sketch |
| --- | --- | --- | --- | --- |
| `evt.tower.01` | « Le point de vue » | The stairs still hold, mostly | B « Grimper au sommet » · C « Monter à mi-hauteur » · L | B: 80 % `reveal_area` 3 · 20 % `reveal_area` 3 + loss 5 % (fall). C: `reveal_area` 2 |
| `evt.tower.02` | « L'antenne qui grésille » | A radio loops a message in an old code | C « Enregistrer le message » · B « Remettre l'émetteur en marche » · L | C: 70 % `labs` fragment · 30 % `chain_start: any`. B: 50 % recruits `scout` 2–4 (survivors answer) · 50 % skirmish 15 `penitent_horde` (the cult answers) → win plasma 150–250 |
| `evt.tower.03` | « Les étages effondrés » | Floors pancaked into each other, offices below | B « Descendre dans les décombres » · C « Fouiller le rez-de-chaussée » · L | B: 65 % plastic 700–1 100 · 35 % loss 15 % + plastic 300. C: plastic 300–500 |
| `evt.tower.04` | « Le nid » | Huge mutated birds nest in the top floors | B « Chasser » · C « Attendre la nuit » · L | B: 75 % mushroom 600–900 · 25 % loss 10 %. C: `delay` 30 min + mushroom 300–500 |

### Laboratory (5)

| Id | Title | Premise | Choices | Outcome sketch |
| --- | --- | --- | --- | --- |
| `evt.laboratory.01` | « Le sas de décontamination » | An airlock asks for a procedure no one remembers | C « Respecter la procédure » · B « Court-circuiter le sas » · L | C: `delay` 30 min + 60 % `chain_start: any` · 40 % `labs` fragment. B: 60 % plasma 200–400 · 40 % loss 15 % (toxic) |
| `evt.laboratory.02` | « La salle des échantillons » | Rows of labelled jars, a sealed freezer | C « Étiqueter et emporter » · B « Ouvrir le congélateur scellé » · L | C: `labs` fragment (or `sleepers` when unlocked). B: 50 % `chain_start: any` · 30 % loss 20 % · 20 % plasma 300 |
| `evt.laboratory.03` | « Le terminal allumé » | A screen still glows; a security machine stands idle | C « Copier les fichiers » · B « Interroger le système » · L | C: `labs` fragment. B: 50 % `chain_start: any` · 50 % skirmish 6 `war_machine` → win plasma 200–300 + `labs` fragment |
| `evt.laboratory.04` | « Le bureau du directeur » | A safe behind a portrait | B « Forcer le coffre » · C « Chercher la combinaison » · L | B: 75 % plasma 300–500 + water 50–100 · 25 % skirmish 4 `war_machine` (alarm) → win same loot. C: `delay` 45 min + plasma 150–250 + `labs` fragment |
| `evt.laboratory.05` | « La fosse d'essai » (Act II: `labs` ≥ 4) | A test pit lined with black, warm stone | C « Prélever un éclat » · B « Descendre dans la fosse » · L | C: `sleepers` fragment + plasma 100–200. B: 50 % `sleepers` fragment + `chain_start: any` · 50 % loss 25 % |

### Grove (4)

| Id | Title | Premise | Choices | Outcome sketch |
| --- | --- | --- | --- | --- |
| `evt.grove.01` | « Les spores dorées » | Gold spores drift in a clearing | C « Masques en place, récolter » · B « Récolter à mains nues » · L | C: mushroom 500–800. B: 70 % mushroom 900–1 400 · 30 % loss 10 % |
| `evt.grove.02` | « L'arbre qui chante » | A trunk hums when touched | C « Écouter » · B « Abattre l'arbre » · L | C: 40 % `chain_start: any` · 60 % `labs` fragment. B: 70 % mushroom 800–1 200 · 30 % loss 10 % (lost in the woods) |
| `evt.grove.03` | « Les égarés » | Hermits half-covered in mycelium share their fire | C « Partager leur repas » · B « Exiger le passage » · L | C: recruits `cultivator` 2–4. B: skirmish 25 `root_warden` (Symbiose infantry, 036) → win mushroom 600–900 |
| `evt.grove.04` | « Le cercle de champignons » | A perfect ring of white caps | C « Contourner le cercle » · B « Entrer dans le cercle » · L | C: mushroom 300–500. B: 40 % `sleepers` fragment (Act II; else `labs`) · 40 % `delay` 60 min + mushroom 1 000 · 20 % loss 15 % |

### Depot (4)

| Id | Title | Premise | Choices | Outcome sketch |
| --- | --- | --- | --- | --- |
| `evt.depot.01` | « Le champ de mines » | Signs, craters, a hangar beyond | C « Déminer pas à pas » · B « Foncer vers le hangar » · L | C: `delay` 40 min + plastic 600–900. B: 60 % plastic 1 000–1 500 · 40 % loss 20 % + plastic 500 |
| `evt.depot.02` | « Caisses d'armement » | Crates of old munitions, some wired | C « Inventorier sans toucher » · B « Ouvrir les caisses » · L | C: plastic 400–600 + plasma 80–120. B: 70 % plastic 800–1 200 + plasma 150–250 · 30 % loss 15 % |
| `evt.depot.03` | « Le registre du quartier-maître » | A ledger chained to a desk | C « Recopier le registre » · B « Emporter registre et coffre » · L | C: 60 % `chain_start: any` · 40 % `labs` fragment. B: plasma 150–300 + 50 % `chain_start: any` |
| `evt.depot.04` | « La sentinelle automatique » | An armed sentry machine still sweeps the yard | B « Neutraliser la sentinelle » · C « Ramper sous son champ » · L | B: skirmish 8 `war_machine` → win plasma 300–500 + plastic 600–900. C: 60 % plastic 400–700 · 40 % loss 10 % |

### Autel des cendres (4, tier ≥ 2)

| Id | Title | Premise | Choices | Outcome sketch |
| --- | --- | --- | --- | --- |
| `evt.ash_altar.01` | « Les cloches de cendre » | Cultists chant around bowls of grey ash | B « Disperser les fidèles » · C « Observer la cérémonie » · L | B: skirmish 25 `penitent_horde` + 5 `hemorrhage_cultist` → win plasma 200–400 + `chain_start: first_ash_censer`. C: 60 % `chain_start: first_ash_censer` · 40 % `sleepers` fragment (Act II; else `labs`) |
| `evt.ash_altar.02` | « L'offrande » | Cups of glowing ash left for the Dormeurs | C « Prendre une seule coupe » · B « Vider l'autel » · L | C: plasma 150–250. B: 50 % plasma 400–600 · 50 % plasma 400 + skirmish 20 `penitent_horde` (the faithful return) |
| `evt.ash_altar.03` | « Le pèlerin enchaîné » | A pilgrim chained to the altar begs, then preaches | C « Le libérer » · B « L'interroger sans ménagement » · L | C: recruits `founder` 1–2 + 30 % `chain_start: first_ash_censer`. B: `sleepers` fragment (Act II; else `labs`) |
| `evt.ash_altar.04` | « La bouche d'ombre » (`sleepers` ≥ 2) | A vent breathes warm ash from very deep | C « Descendre une sonde » · B « Descendre soi-même » · L | C: `sleepers` fragment. B: 50 % `sleepers` fragment + plasma 500 · 50 % loss 25 % |

### Source souterraine (3)

| Id | Title | Premise | Choices | Outcome sketch |
| --- | --- | --- | --- | --- |
| `evt.spring.01` | « Eau claire » | Clear, cold water in a stone basin | C « Filtrer et remplir » · B « Pomper tout le bassin » · L | C: water 50–90. B: water 100–160 + 50 % `deplete_site` |
| `evt.spring.02` | « La lueur sous l'eau » | A glow at the bottom: plasma deposits | C « Recueillir les dépôts au bord » · B « Plonger » · L | C: plasma 100–200. B: 70 % plasma 250–450 · 30 % loss 10 % |
| `evt.spring.03` | « Les gardiens du puits » | A village guards the spring | C « Commercer » · B « Prendre le puits » · L | C: water 40–70 + recruits `carrier` 1–2. B: skirmish 15 `legionnaire` (village militia) → win water 120–200; loss: nothing more |

### Trouvailles (6, plain explores, no choice)

| Id | Title | Outcome |
| --- | --- | --- |
| `evt.trouvaille.01` | « Cache de contrebandier » | plastic 200–400 |
| `evt.trouvaille.02` | « Sac de semences » | mushroom 200–400 |
| `evt.trouvaille.03` | « Batterie oubliée » | plasma 40–90 |
| `evt.trouvaille.04` | « Feuillet déchiré » | `labs` fragment |
| `evt.trouvaille.05` | « Gourde de métal » | water 15–30 |
| `evt.trouvaille.06` | « Traces de pas » | `reveal_area` 2 |

Unit codes in skirmishes are existing codes ([`024`](../024-player-combat-pvp/spec.md), [`025`](../025-lawless-human-faction/spec.md), [`036`](../036-faction-symbiosis/spec.md), [`039`](../039-confederation-identity/spec.md)).

## 4. Loose lore fragments (16)

### Arc `labs` — « Les Laboratoires » (Act I–II)

| Id | Title | Source | One line |
| --- | --- | --- | --- |
| `frag.labs.1` | « Bienvenue à Halden-3 » | Livret d'accueil, An −6 | Cheerful onboarding: badges, curfews, « ne descendez jamais sous le niveau −4 ». |
| `frag.labs.2` | « Note de service n° 212 » | Direction Halden, An −4 | Budget doubled for "deep work"; the guard regiment arrives. |
| `frag.labs.3` | « Lettre à Mila » | Technicienne anonyme, An −3 | A tech writes home about warm walls and a hum she hears at night. |
| `frag.labs.4` | « Inventaire du niveau −3 » | Magasinier, An −3 | Dry inventory: drills, plasma cells, « échantillons noirs (ne pas étiqueter) ». (Act II gate counts from here) |
| `frag.labs.5` | « Procès-verbal de sécurité » | 4e Régiment de garde, An −2 | A guard deserted after seeing "a wall that moved". |
| `frag.labs.6` | « Mémo : inducteurs simplifiés » | Ingénierie, An −2 | The civil inductor is approved: "the principle works without the sample, at 3 % yield". |
| `frag.labs.7` | « Dernier bulletin interne » | Halden-6, An 0 | Evacuation drill announced for the night of the Collapse. |
| `frag.labs.8` | « Graffiti, cantine de Halden-3 » | Inconnu, An 0 | « ILS N'ONT RIEN CONSTRUIT. ILS ONT RÉVEILLÉ. » (Act II only) |

### Arc `sleepers` — « Ce qui dormait » (Act II–III, unlocked by 049's condition)

| Id | Title | Source | One line |
| --- | --- | --- | --- |
| `frag.sleepers.1` | « Pourquoi “Dormeurs” » | Note de Dr I. Varga, An −5 | The name was a joke about a structure that "breathes like a sleeper". |
| `frag.sleepers.2` | « Datation impossible » | Laboratoire de géologie, An −5 | The black rock is older than the layers above it — impossible. |
| `frag.sleepers.3` | « Le chant » | Relevé acoustique, An −4 | A low frequency rises each night, a little louder. |
| `frag.sleepers.4` | « Psaume de l'aube grise » | Liturgie des cendres, An 12 | The cult sings that the Dormeurs did not die, they "closed their eyes to let us live". |
| `frag.sleepers.5` | « Carte des puits » | Halden, An −2 | Every Halden site sits above the same buried shape. |
| `frag.sleepers.6` | « Ordre d'activation, Site Zéro » | Direction Halden, An 0 | The order to "complete the circuit" at 23 h 40. Unsigned. (Act III) |
| `frag.sleepers.7` | « Ce qu'a vu le sismographe » | Station sismique, An 0 | The quake did not spread from Site Zéro — it converged on it. (Act III) |
| `frag.sleepers.8` | « Lettre jamais envoyée » | Dr I. Varga, An 1 | Varga survived; she believes something is still listening. (Act III; teases `053`) |

## 5. Relics (6)

Effects use 050's vocabulary and bounds. Durations and cooldowns are scaled by `GAME_TIME_SCALE`.

| Code | Name (FR) | Flavour | Acquisition | Rebuild cost / guardians |
| --- | --- | --- | --- | --- |
| `mother_compass` | « La Boussole-Mère » (Confédération) | A compass of living polymer whose needle never points north. Técla Orée steered the first convoys through the plasma storms with it. | `rebuild` | 70 000 plastic, 50 000 mushroom, 15 000 plasma, 2 500 water, 16 h |
| `strain_heart` | « Le Cœur de Souche » (Symbiose) | A glass capsule where the original S-9 strain still beats, slowly, like a heart. | `excavate` | Unguarded; the dig costs troops to the spores |
| `rampart_key` | « La Clé du Protocole Rempart » (Bastion) | A command key that could lock any Halden site. The Order swore never to rebuild it. | `rebuild` | 50 000 plastic, 70 000 mushroom, 20 000 plasma, 2 500 water, 16 h |
| `first_ash_censer` | « L'Encensoir de la Première Cendre » (Liturgie des cendres) | A censer holding ash from the Site Zéro fires. It never cools. | `excavate` | Guarded: skirmish 120 `penitent_horde`, 40 `hemorrhage_cultist`, 6 `cinder_titan` |
| `halden_prism` | « Le Prisme Halden » (neutral, human prototype) | A lens of black crystal that was not grown but dug up. It focuses plasma — and sings. | `rebuild` | 60 000 plastic, 60 000 mushroom, 35 000 plasma, 3 000 water, 20 h |
| `sleeper_eye` | « L'Œil du Dormeur » (neutral, older) | A smooth black oval, closed like an eyelid. It was here long before Halden. **Starts dormant.** | `excavate` | Guarded: skirmish 40 `war_machine`, 30 `disruptor`, 4 `prime_unit` (« Échos », Singularity machines) |

### Powers

| Relic | Power | Kind | Effects | Drawbacks / cost | Hidden |
| --- | --- | --- | --- | --- | --- |
| Boussole-Mère | « Cap tenu » | passive | `movement_speed_multiplier` 1.10 non_combat (player); `carrier_capacity_multiplier` 1.10 | `production_multiplier` plasma 0.90 (city) | no |
| | « Couloir de vent » | active | `movement_speed_multiplier` 1.30 all, from city, 2 h | cost 1 500 plasma; cooldown 24 h | no |
| | « Relevé » | active (cell) | `reveal_area` 4 around the target | cost 500 water; cooldown 12 h | **yes** — hint « Orée écrit que l'aiguille “sent le métal mort” à travers la terre. » |
| Cœur de Souche | « Pulsation » | passive | `production_multiplier` mushroom 1.20 (city) | `production_multiplier` plastic 0.90 (city) | no |
| | « Floraison » | active | `grant_resources` mushroom, 3 h of production | cost 300 water; cooldown 24 h | no |
| | « Essaimage » | world (`held_for` 72 h) | `spawn_sites` `grove` × 3, radius 10; announce « Des bosquets inconnus percent les ruines. » | — | **yes** — « La souche veut s'étendre, note Brune. Elle attend qu'on la laisse en paix. » |
| Clé du Rempart | « Périmètre » | passive | `defense_life_multiplier` 1.15 (city) | `movement_speed_multiplier` 0.90 combat, from city | no |
| | « Verrouillage » | active | `combat_life_multiplier` 1.20 `defending_city`, 6 h | cost 3 000 plasma; cooldown 48 h | no |
| | « Sentinelle » | passive | `detection_bonus` +1; `theft_chance_delta` −0.15 | — | **yes** — « Marchetti : “Le Rempart voit venir. Il l'a toujours fait.” » |
| Encensoir | « Ferveur » | passive | `combat_attack_multiplier` 1.10 `attacking_from_city` | `system_aggression` `the_ash_liturgy` +600; `production_multiplier` mushroom 0.95 (city) | no |
| | « Nuit sans étoiles » | active | `conceal_outgoing_attacks`, 2 h | cost 2 000 plasma; `troop_toll` 0.05 combat (instant); cooldown 48 h | no |
| | « Appel des fidèles » | world (`held_for` 96 h) | `spawn_sites` `ash_altar` × 2, radius 8; announce « Des cloches de cendre sonnent quelque part. » | — | **yes** — « Mère Ocre : “Là où brûle l'encens, les fidèles viennent.” » |
| Prisme Halden | « Focale » | passive | `production_multiplier` plasma 1.25 (city) | `energy_consumption_multiplier` 1.10 (city) | no |
| | « Surcharge » | active | `grant_resources` plasma, 4 h of production | cost 300 water; cooldown 24 h | no |
| | « Résonance » | world (`on_activate`, cooldown 7 days) | `awaken_relic` `sleeper_eye`; `trigger_world_event` `story_resonance`; announce « Un chant grave traverse le sol, d'un bout à l'autre du monde. » | — | **yes** — « Varga : “Le prisme chante quand l'autre ouvre l'œil.” » |
| Œil du Dormeur | « Veille » | passive | `expedition_reward_multiplier` 1.25 (player) | `production_multiplier` water 0.80 (city) | no |
| | « Regard » | active (cell) | `reveal_area` 6 around the target | cost 1 000 plasma; cooldown 24 h | no |
| | « Ce qui regarde en retour » | world (`held_for` 7 days) | `trigger_world_event` `story_gaze`; `spawn_sites` `laboratory` × 2, radius 12; announce « Pendant une nuit entière, personne n'a rêvé. » | — | **yes** — « Ce qui veille ne dort que d'un œil. » |

Œil du Dormeur: all powers inactive while dormant (« Paupière close »); awakened by any Prisme's « Résonance » or by the 48 h « Éveiller » study (050).

Power ids (content and API): `compass.steady`, `compass.corridor`, `compass.survey` · `heart.pulse`, `heart.bloom`, `heart.swarm` · `key.perimeter`, `key.lockdown`, `key.sentinel` · `censer.fervour`, `censer.starless`, `censer.call` · `prism.focus`, `prism.overload`, `prism.resonance` · `eye.watch`, `eye.gaze`, `eye.gaze_back` (in table order).

## 6. Story chains

Each chain lists its fragments (title, one line, what it reveals) and the **scene** of the private site that the previous fragment revealed (choices C / B / L as in 049: non-`leave` choices always lead to the fragment). Anchor distances are from the previous site. Act gates use 049 conditions. Every fragment carries `relic_hint` where it hints at a hidden power.

### 6.1 La Boussole-Mère (`mother_compass`, rebuild, 6 fragments)

Start: `chain_start` from `evt.convoy.01`, `evt.tower.02`, `evt.laboratory.01/02/03`, `evt.depot.03`, `evt.grove.02` (`any`; ×2 for Confédération). Act I.

| Step | Fragment (title — one line) | Reveals (site name, anchor) | Scene at the revealed site |
| --- | --- | --- | --- |
| 1 | « Bordereau n° 4471 » — a Halden convoy carried « un instrument de navigation vivant » to Orée. | « Dernier relais du convoi », ruins/forest, 8–12 | — |
| 2 | « Carnet de route, T. Orée » — the instrument guided trucks through plasma storms. | « Relais radio de la Crête », ruins, 10–14 | Relay: an abandoned truck stop. C « Fouiller la cabine » · B « Forcer le coffre de bord » (loss 10 %) · L |
| 3 | « Fréquence 88,2 » — radio transcript: the needle always points to the same place, underground. | « Atelier des polymères », ruins, 8–12 | Radio mast in the wind. C « Recopier les fréquences » (`delay` 30 min) · B « Grimper jusqu'à l'émetteur » (loss 5 %) · L |
| 4 | « Protocole de culture du polymère vivant » — the shell was grown; « elle a besoin d'un cœur ». | « Puits de forage Halden-6 », ruins, 12–16 | Overgrown vats of living polymer. C « Prélever un échantillon » · B « Vider les cuves » (skirmish 6 `war_machine`) · L |
| 5 | « Échantillon S-noyau » — a black shard from the drill; the needle was built around it. *(hint: « sent le métal mort »)* | « Archives de la Coopérative d'Orée », ruins, 8–12 | Drill head over a dark shaft. C « Descendre au treuil » (`delay` 45 min) · B « Descendre en rappel » (loss 15 %) · L |
| 6 | « Schéma complet de la Boussole-Mère » — Orée's plans, with a warning: « elle ne pointe pas le nord ; elle pointe ce qui dort ». | — (rebuild unlocked) | Archive room: C « Déchiffrer les plans » · B « Emporter les armoires » (plastic 400 bonus) · L |

### 6.2 Le Cœur de Souche (`strain_heart`, excavation, 6 fragments)

Start: `chain_start` from `evt.grove.02` and other `any` sources (×2 for Symbiose). Act I.

| Step | Fragment | Reveals | Scene |
| --- | --- | --- | --- |
| 1 | « Étiquette de bocal : S-9 » — strain found at −400 m, grows only on black rock. | « Serre de quarantaine », forest, 8–12 | — |
| 2 | « Rapport d'incident, J. Brune » — a technician infected; he says he hears "the network". | « Dortoir des techniciens », ruins, 8–12 | Greenhouse bursting with mycelium. C « Avancer masqués » · B « Brûler un passage » (loss 10 %) · L |
| 3 | « Lettre de Jonas à sa sœur » — he walks into the forest: « la souche m'a montré où bat son cœur ». *(hint « Essaimage »)* | « Clairière des filaments », forest, 10–14 | Bunk room with spores on every bed. C « Fouiller les casiers » · B « Arracher les cloisons » (loss 5 %) · L |
| 4 | « Relevé de croissance » — the mycelium grows toward one point, faster since the Collapse. | « Lit de rivière asséché », any, 8–12 | Glowing filaments carpet a clearing. C « Suivre les filaments » (`delay` 30 min) · B « Couper au plus court » (loss 10 %) · L |
| 5 | « Chant des porteurs » — Symbiose oral song: the first colonists buried the strain's capsule « sous les Racines-Mères ». | Dig site « Racines-Mères », forest, 10–14 | Dry riverbed with fungal "veins". C « Sonder les berges » · B « Creuser au centre » (loss 10 %) · L |
| 6 | « Ce que dit le Cœur » — granted by the dig: a few lines no one wrote, felt rather than read. | — | **Dig**: roots wrap a glass capsule. C « Dégager les racines une à une » (`delay` 60 min, loss 5 % cultivators spared) · B « Trancher les racines » (loss 20 %) · L. Both: fragment 6 + `relic_dig`. |

### 6.3 La Clé du Protocole Rempart (`rampart_key`, rebuild, 7 fragments)

Start: `chain_start` from `evt.depot.03` and other `any` sources (×2 for Bastion). Act I.

| Step | Fragment | Reveals | Scene |
| --- | --- | --- | --- |
| 1 | « Ordre de mission, 4e Régiment de garde » — guard Halden sites under the Protocole Rempart. | « Poste de garde Est », ruins, 8–12 | — |
| 2 | « Registre des rondes » — night shifts; guards forbidden to look into « la fosse ». | « Casemate 12 », ruins/forest, 8–12 | Guard post, rusted gate. C « Lire le registre » · B « Forcer l'armurerie » (skirmish 8 `war_machine`) · L |
| 3 | « Note du commandant A. Marchetti » — the key: a module that can lock any Halden site. | « Centre de transmissions », ruins, 10–14 | Casemate with a working periscope. C « Observer d'abord » (`delay` 20 min) · B « Entrer en force » (loss 10 %) · L |
| 4 | « Message intercepté, nuit de l'Effondrement » — order to lock Site Zéro with the night shift inside. Marchetti obeyed. | « Dépôt souterrain », any, 8–12 | Racks of radios. C « Rebrancher un poste » · B « Démonter les baies » (plastic 500) · L |
| 5 | « Inventaire : module K-Rempart (démonté) » — the key was split into parts after the Collapse. *(hint « Sentinelle »)* | « Chapelle du régiment », ruins, 10–14 | Flooded depot. C « Pomper l'eau » (`delay` 45 min) · B « Plonger » (loss 15 %) · L |
| 6 | « Serment du Bastion » — the founders swear never to rebuild the key « tant que la fosse dort ». | « Bunker de commandement », ruins, 12–16 | Chapel with names carved on the walls. C « Recopier les noms » · B « Ouvrir le reliquaire de l'autel » (loss 5 %) · L |
| 7 | « Schéma complet de la Clé » — its core is a lattice of black stone that "remembers every lock". | — (rebuild unlocked) | Command bunker sealed by its own protocol. C « Retrouver le code » (`delay` 60 min) · B « Faire sauter la porte » (skirmish 12 `war_machine`) · L |

### 6.4 L'Encensoir de la Première Cendre (`first_ash_censer`, excavation guarded, 6 fragments)

Start: `chain_start: first_ash_censer` only from `ash_altar` events. Act I (tier ≥ 2 sites make it a mid-game chain).

| Step | Fragment | Reveals | Scene |
| --- | --- | --- | --- |
| 1 | « Psaume de la cendre, verset I » — the faithful sing of « la Première Cendre » kept in a censer. | « Autel abandonné », any, 8–12 | — |
| 2 | « Confession d'un pèlerin » — Mère Ocre gathered the ash of Site Zéro's fires into a censer. | « Halte des pèlerins », any, 10–14 | Abandoned altar, bells without clappers. C « Écouter le vent dans les cloches » · B « Renverser l'autel » (skirmish 15 `penitent_horde`) · L |
| 3 | « Carte gravée sur os » — a pilgrimage route carved on a femur. *(hint « Appel des fidèles »)* | « Ossuaire du col », ruins, 10–14 | Pilgrims' camp, still warm. C « Fouiller les sacs » · B « Attendre leur retour et les interroger » (skirmish 20 `penitent_horde`) · L |
| 4 | « Rapport Halden : combustion anormale » — the black dust burns without being consumed. | « Four de crémation Halden », ruins, 8–12 | Ossuary of skulls painted with ash. C « Suivre les marques » · B « Briser le mur d'os » (loss 10 %) · L |
| 5 | « Dernière homélie de Mère Ocre » — she buried the censer « là où la première cendre est tombée ». | Dig site « Fosse de la Première Cendre », any, 12–16 | Halden incinerator with warm ash. C « Tamiser les cendres » (`delay` 40 min) · B « Rallumer le four » (loss 15 %) · L |
| 6 | « Inscription sur l'encensoir » — granted by the dig: « Qui le porte sera cherché. » | — | **Dig (guarded)**: a ring of cultists around a pit. B « Attaquer les gardiens » (skirmish, see relic table, strategy `opening_strike`) · C « Attaquer à l'aube » (same skirmish, `hold_the_line`, `delay` 60 min) · L. Win → fragment 6 + `relic_dig`; loss → site kept. |

### 6.5 Le Prisme Halden (`halden_prism`, rebuild, 6 fragments)

Start: `chain_start` from `laboratory` events with condition `fragment_count labs ≥ 2`. Act II.

| Step | Fragment | Reveals | Scene |
| --- | --- | --- | --- |
| 1 | « Note interne : projet PRISME » — a lens to focus inductor plasma. | « Annexe d'optique », ruins, 8–12 | — |
| 2 | « Cahier de Dr I. Varga, p. 112 » — the crystal was not grown; it was excavated. | « Salle blanche », ruins, 10–14 | Optics annex, benches of shattered lenses. C « Trier les débris » · B « Ouvrir la chambre forte » (skirmish 6 `war_machine`) · L |
| 3 | « Mesures de résonance » — the crystal sings at the frequency recorded under Site Zéro. | « Station sismique », any, 10–14 | Clean room under emergency light. C « Respecter le protocole » (`delay` 30 min) · B « Couper l'alimentation » (loss 10 %) · L |
| 4 | « Lettre de démission » — a researcher quits: « on n'éclaire pas, on réveille ». | « Logement de fonction », ruins, 8–12 | Seismic station, needles still twitching. C « Relever les bandes » · B « Démonter les capteurs » (plasma 150) · L |
| 5 | « Journal de Varga, dernière entrée » — Varga links the prism and « l'œil ». *(hint « Résonance »)* | « Coffre du directeur », ruins, 10–14 | Staff flat, a packed suitcase never taken. C « Lire les lettres » · B « Forcer la valise » · L |
| 6 | « Schéma complet du Prisme » — plans, and Varga's request: « ne le faites jamais chanter ». | — (rebuild unlocked) | Director's vault. C « Chercher la combinaison » (`delay` 45 min) · B « Découper la porte » (loss 10 %) · L |

### 6.6 L'Œil du Dormeur (`sleeper_eye`, excavation guarded, 7 fragments)

Start: `chain_start` from `laboratory` and `ash_altar` events with condition `fragment_count sleepers ≥ 3`. Act III.

| Step | Fragment | Reveals | Scene |
| --- | --- | --- | --- |
| 1 | « Glyphes relevés à −600 m » — marks that are not human writing. | « Puits d'observation », ruins, 10–14 | — |
| 2 | « Traduction partielle » — a Halden linguist finds one sign meaning both "eye" and "door". | « Galerie effondrée », any, 10–14 | Observation shaft breathing warm air. C « Descendre une caméra » · B « Descendre en cordée » (loss 15 %) · L |
| 3 | « Rapport VARGA-7 » — the decoding system claims the Dormeurs "left a watcher". | « Salle des serveurs », ruins, 10–14 | Collapsed gallery with glyphs on black walls. C « Photographier les glyphes » (`delay` 30 min) · B « Dégager l'éboulis » (loss 10 %) · L |
| 4 | « Signal machine » — a transmission in machine code: others seek the watcher too. | « Antenne silencieuse », any, 12–16 | Server room, a terminal wakes as you enter. C « Copier les journaux » · B « Débrancher le système » (skirmish 10 `war_machine`) · L |
| 5 | « Croquis du cratère » — a vitrified crater where "the eye was set down". | « Lisière du cratère », any, 10–14 | Machine antenna, recently repaired. C « Écouter le signal » · B « Saboter l'antenne » (skirmish 12 `disruptor`) · L |
| 6 | « Ce qui veille » — the watcher's eye is closed, not dead. *(hint « Ce qui regarde en retour »)* | Dig site « Cratère vitrifié », any, 8–12 | Glass-smooth crater edge, machine tracks. C « Contourner par l'est » (`delay` 40 min) · B « Couper par le centre » (loss 15 %) · L |
| 7 | « Paupière » — granted by the dig: the Eye's surface is cold until « le prisme chante ». | — | **Dig (guarded)**: machines (« Échos ») guard the crater's heart. B « Engager les machines » (skirmish, relic table, `opening_strike`) · C « Les attirer à l'écart » (same, `hold_the_line`, `delay` 60 min) · L. Win → fragment 7 + `relic_dig` (copy **dormant**); loss → site kept. |

Dig events with no copy left: the fragment is still granted (the story completes), the consolation outcome is plasma 500 + water 100 and « Quelqu'un est passé avant vous. Il ne reste que l'empreinte. ».

## 7. Story quests (052)

Authored here as `STORY_QUESTS: StoryQuestDefinition[]` (shape of [`052`](../052-quests-and-achievements/spec.md) « Story quests — contract », type in `core/objective/type/story-quest.ts`) in `apps/server/src/content/quests/story.ts` (`#content/quests/story`, replacing the empty array 052 ships), with their French titles and texts in `#content/quests/story-texts` (looked up by `code` on the server and sent by the API in `ObjectiveView.story`). [`049`](../049-exploration-sites-events/spec.md) calls `startStoryQuest` for `order` 1 of a chain when the chain starts (fragment 1), and for `order` 1 of a lore arc when its first fragment is found; 052 starts the next step on claim. Conditions are `state` metrics from 052's list, backed by `StoryStatePort` (049 / 050): `story:has_fragment:<fragment_id>`, `story:site_visited:<site_code>`, `story:fragment_count:<arc>` and `story:holds_relic:<relic_code>` (the table below drops the `story:` prefix). Rewards are resources only (fragments keep coming from the sites; no `grants` in the first release). The `Final` mark is `is_final`; it counts nothing (049 counts `story_chains_completed` when the Journal chain completes).

| Code | Chain code | Order | Title (FR) | Condition (`story:` metric, target 1 unless stated) | Reward (plastic / mushroom / plasma / water) | Final |
| --- | --- | --- | --- | --- | --- | --- |
| `chain_mother_compass_01` | `chain_mother_compass` | 1 | « Le convoi perdu » | `has_fragment:frag.mother_compass.1` | 1 500 / 1 500 / — / — | |
| `chain_mother_compass_02` | | 2 | « La fréquence » | `has_fragment:frag.mother_compass.3` | 3 000 / 3 000 / 300 / — | |
| `chain_mother_compass_03` | | 3 | « Le cœur de la boussole » | `has_fragment:frag.mother_compass.5` | 5 000 / 5 000 / 800 / 100 | |
| `chain_mother_compass_04` | | 4 | « Reconstituer la Boussole-Mère » | `holds_relic:mother_compass` | — / — / 2 000 / 300 | ✓ |
| `chain_strain_heart_01` | `chain_strain_heart` | 1 | « S-9 » | `has_fragment:frag.strain_heart.1` | 1 500 / 1 500 / — / — | |
| `chain_strain_heart_02` | | 2 | « La lettre de Jonas » | `has_fragment:frag.strain_heart.3` | 3 000 / 3 000 / 300 / — | |
| `chain_strain_heart_03` | | 3 | « Sous les Racines-Mères » | `holds_relic:strain_heart` | — / 5 000 / 1 000 / 200 | ✓ |
| `chain_rampart_key_01` | `chain_rampart_key` | 1 | « Le 4e Régiment » | `has_fragment:frag.rampart_key.1` | 1 500 / 1 500 / — / — | |
| `chain_rampart_key_02` | | 2 | « La nuit de l'Effondrement » | `has_fragment:frag.rampart_key.4` | 3 000 / 3 000 / 400 / — | |
| `chain_rampart_key_03` | | 3 | « Le serment » | `has_fragment:frag.rampart_key.6` | 5 000 / 5 000 / 800 / 100 | |
| `chain_rampart_key_04` | | 4 | « Reconstituer la Clé » | `holds_relic:rampart_key` | — / — / 2 000 / 300 | ✓ |
| `chain_first_ash_censer_01` | `chain_first_ash_censer` | 1 | « Le premier verset » | `has_fragment:frag.first_ash_censer.1` | 2 000 / 2 000 / 200 / — | |
| `chain_first_ash_censer_02` | | 2 | « La route des os » | `has_fragment:frag.first_ash_censer.3` | 4 000 / 4 000 / 600 / — | |
| `chain_first_ash_censer_03` | | 3 | « La Fosse de la Première Cendre » | `holds_relic:first_ash_censer` | 6 000 / 6 000 / 1 500 / 200 | ✓ |
| `chain_halden_prism_01` | `chain_halden_prism` | 1 | « Projet PRISME » | `has_fragment:frag.halden_prism.1` | 2 000 / 2 000 / 300 / — | |
| `chain_halden_prism_02` | | 2 | « On n'éclaire pas, on réveille » | `has_fragment:frag.halden_prism.4` | 4 000 / 4 000 / 800 / 100 | |
| `chain_halden_prism_03` | | 3 | « Reconstituer le Prisme » | `holds_relic:halden_prism` | — / — / 3 000 / 300 | ✓ |
| `chain_sleeper_eye_01` | `chain_sleeper_eye` | 1 | « Les glyphes » | `has_fragment:frag.sleeper_eye.1` | 3 000 / 3 000 / 500 / — | |
| `chain_sleeper_eye_02` | | 2 | « Le guetteur » | `has_fragment:frag.sleeper_eye.3` | 5 000 / 5 000 / 1 000 / 100 | |
| `chain_sleeper_eye_03` | | 3 | « Le cratère vitrifié » | `site_visited:sleeper_eye.7` (the dig, won or not) | 6 000 / 6 000 / 1 500 / 200 | |
| `chain_sleeper_eye_04` | | 4 | « Ouvrir l'Œil » | `holds_relic:sleeper_eye` | — / — / 3 000 / 500 | ✓ |
| `lore_labs_01` | `lore_labs` | 1 | « Les Laboratoires » | `fragment_count:labs` ≥ 4 | 2 000 / 2 000 / 200 / — | |
| `lore_labs_02` | | 2 | « Tout Halden » | `fragment_count:labs` ≥ 8 | 4 000 / 4 000 / 600 / 100 | ✓ |
| `lore_sleepers_01` | `lore_sleepers` | 1 | « Ce qui dormait » | `fragment_count:sleepers` ≥ 4 | 3 000 / 3 000 / 500 / — | |
| `lore_sleepers_02` | | 2 | « Les Dormeurs » | `fragment_count:sleepers` ≥ 8 | 5 000 / 5 000 / 1 000 / 200 | ✓ |

Quest texts (≤ 200 characters each) point the player to the Journal and the map; they never contain coordinates (the Journal holds them).

## 8. Story world events (053)

Authored here as `STORY_EVENTS: StoryEventDefinition[]` (shape of [`053`](../053-world-events/spec.md) « Story events », type declared with this pack at `core/world-event/type/story-event.ts`) in `apps/server/src/content/world-events/story.ts` (`#content/world-events/story`), texts in `#content/world-events/story-texts` (title ≤ 60, body ≤ 900 characters, same tone rules; served by the API in `WorldEventView.story`). Each unlocks one **world** Journal entry (`frag.world.<n>`, arc « Chroniques du monde », 049) so the shared lore stays readable after the announcement.

| Code | Trigger | Effects | Body (one line) |
| --- | --- | --- | --- |
| `story_first_ruins` | `after_days` 3 | `spawn_sites` `laboratory` × 6; `unlock_journal_entry` `frag.world.1` | « Les éboulis de la dernière tempête ont mis au jour des bâtiments blancs, scellés, marqués d'un même nom : Halden. » |
| `story_halden_broadcast` | `server_counter` `fragments_found` 300 | `unlock_journal_entry` `frag.world.2`; `spawn_sites` `tower` × 4 | A pre-collapse emergency broadcast starts looping on every old radio: an evacuation order for « tout le personnel Halden ». |
| `story_ash_bells` | `server_counter` `site_events_resolved` 1 000 | `unlock_journal_entry` `frag.world.3`; `spawn_sites` `ash_altar` × 4; `start_world_event` `ash_night` after 48 h | The Liturgy's bells ring all night: « les fouilleurs dérangent le sommeil ». The Nuit des cendres is announced. |
| `story_resonance` | `relic` (`halden_prism`, `prism.resonance`) | `unlock_journal_entry` `frag.world.4`; `spawn_sites` `laboratory` × 3 | The first time a Prisme sings, every inductor in the world flickers at the same second. |
| `story_gaze` | `relic` (`sleeper_eye`, `eye.gaze_back`) | `unlock_journal_entry` `frag.world.5`; `start_world_event` `mist` after 1 h | One night without dreams, then a mist rises from the craters. Something has looked back. |

`relic` is 053's story trigger kind `{ kind: 'relic', relic_code, power_id }`: the matching relic power (`prism.resonance`, `eye.gaze_back`) carries `trigger_world_event` with the same code, and [`050`](../050-relics/spec.md) fires it through `WorldEventService.triggerStory({ code, relic_code, power_id, at })`. `server_counter` triggers sum 052's `player_counter` codes (`fragments_found`, `site_events_resolved`). Effects use 053's shapes: `spawn_sites { site_type, count }`, `unlock_journal_entry { entry_code }`, `start_world_event { code, delay_hours }`. The five world entries are counted in the content totals of [Testing](#testing) but not in `fragments_found`.

## 9. Art needs ([`047`](../047-original-artwork/spec.md) conventions)

PNG 1024², palette-quantised, ≤ 800 KB, subject centred (square crop, readable at 56 px), mid-dark background, no text, original work only. Placeholders are allowed for the first merge if tracked, and these files join 047's uniqueness test.

| Family | Path | Files | Brief |
| --- | --- | --- | --- |
| Sites | `apps/web/public/sites/<type>.png` | 8 public + `trace`, `dig` (10) | Table in [section 2](#2-public-site-types); same treatment as buildings (one place as subject, seen slightly from above) |
| Relics | `apps/web/public/relics/<code>.png` | 6 | One object on a dark cloth or stone, dramatic side light. Boussole: sand-white polymer shell, teal veins, needle of black stone (Confédération palette). Cœur: glass capsule with a slow-glowing fungal mass (Symbiose). Clé: heavy olive-drab module with a black lattice core (Bastion). Encensoir: blackened censer, ember glow, ash trail (Ash Liturgy). Prisme: black crystal lens in a lab mount, faint plasma halo. Œil: smooth black oval like a closed eyelid, no light (dormant) |
| Building | `apps/web/public/buildings/reliquary.png` | 1 | A reinforced vault built into ruins, a soft glow from a slit, salvage and lab parts |
| Map glyphs | Konva vector shapes (no PNG) | 8 + 2 | Door, truck, broken tower, flask, leaf, crate, flame, droplet; star outline (trace), pick (dig) |

## 10. Review checklist (per data file, at implementation)

| # | Check |
| --- | --- |
| 1 | Length limits and typography pass the 049 content tests. |
| 2 | One revelation at most per fragment; the act gate of each fragment matches the [reveal schedule](#reveal-schedule) (« Dormeurs » absent from Act I texts). |
| 3 | Each choice label is an action; stance matches risk (B riskier and richer than C on average; L always safe). |
| 4 | Expected value of B ≥ C ≥ L at tier 1, and B's worst case ≤ 25 % losses outside skirmishes (checked by a test that computes expected resource value and expected loss per choice). |
| 5 | Every chain step's non-`leave` choices reach the fragment; skirmish strengths are beatable by a mid-game army (checked with the admin combat simulator, [`021`](../021-admin-operator-tools/spec.md)). |
| 6 | Coordinates placeholders only in revealing chain fragments, inside a natural sentence. |
| 7 | Faction portrayal respectful; no real brands, people, places, insignia; no names or imitations of existing works. |
| 8 | Hidden power hints are quotes from a fragment the player can own before getting the relic. |
| 9 | Numbers match the relic table and 050 bounds (content test). |
| 10 | Read aloud once: no anachronism (the world is ≈ An 60), consistent names (Varga, Orée, Marchetti, Brune, Mère Ocre). |

## Testing

| Area | Cases |
| --- | --- |
| Content validation | 049 and 050 content tests run on this pack: counts (8 public types, 34 site events + 6 trouvailles, 16 lore fragments + 5 world entries, 6 chains with 5–7 fragments, 6 relics), references, lengths, gates; 052 / 053 boot validation of `STORY_QUESTS` and `STORY_EVENTS` (codes, contiguous orders, known predicates, counters and world event codes). |
| Balance helpers | Expected value / expected loss per choice at tiers 1–3 (checklist 4); guardian skirmishes simulated against reference armies (checklist 5). |
| Reachability | With conditions, every fragment is obtainable from a fresh player by some sequence (graph test over conditions and `chain_start` sources). |
| Snapshot | One snapshot test per relic of its rendered `effects_text` / `drawbacks_text` (FR formatting). |

## Out of scope

- Full French prose (written at implementation, reviewed with the checklist).
- Achievements, guide steps and daily / weekly tasks ([`052`](../052-quests-and-achievements/spec.md)); non-story world events ([`053`](../053-world-events/spec.md)).
- More relics, more site types, regional content, seasonal arcs.
- Voice, music, animated illustrations.

## Spec cross-links to update on implementation

| Spec | Update |
| --- | --- |
| [`049`](../049-exploration-sites-events/spec.md) | Final counts, gates and chain-start sources as shipped. |
| [`050`](../050-relics/spec.md) | Relic numbers as shipped. |
| [`052`](../052-quests-and-achievements/spec.md) | `STORY_QUESTS` codes, the `story:*` metrics (including `story:fragment_count:<arc>`) and counters as shipped. |
| [`053`](../053-world-events/spec.md) | `STORY_EVENTS` codes, the `relic` trigger kind fired by `WorldEventService.triggerStory`. |
| [`047`](../047-original-artwork/spec.md) | Site, relic and Reliquaire art added to the uniqueness test. |
| `CONTEXT.md` | No new domain terms beyond 049 / 050 (in-world vocabulary stays in this spec). |

## Evidence index (expected paths)

| Area | Paths |
| --- | --- |
| Site types and events | `apps/server/src/content/exploration/site-types.ts`, `content/exploration/events/{bunker,convoy,tower,laboratory,grove,depot,ash_altar,spring,trouvaille}.ts` |
| Lore fragments | `apps/server/src/content/exploration/fragments/{labs,sleepers}.ts` |
| Chains | `apps/server/src/content/exploration/chains/{mother_compass,strain_heart,rampart_key,first_ash_censer,halden_prism,sleeper_eye}.ts` |
| Relics | `apps/server/src/content/relics/{mother_compass,strain_heart,rampart_key,first_ash_censer,halden_prism,sleeper_eye}.ts` |
| Story quests and world events | `apps/server/src/content/quests/{story,story-texts}.ts`, `apps/server/src/content/world-events/{story,story-texts}.ts`, world entries in `content/exploration/fragments/world.ts` |
| Tests | `apps/server/src/content/exploration/content.spec.ts`, `content/relics/content.spec.ts`, `content/balance.spec.ts` |
| Art | `apps/web/public/sites/*.png`, `apps/web/public/relics/*.png`, `apps/web/public/buildings/reliquary.png` |

## Assumptions (confirm on review)

| # | Assumption |
| --- | --- |
| 1 | Names: the labs are « les Laboratoires Halden », the older material « le Substrat », its builders « les Dormeurs », the origin « Site Zéro » under « la Combe-Noire »; dating « An −6 … An 60 ». |
| 2 | The Singularity is tied to the lore (descended from the lab decoding system VARGA-7) only as hints, and its machines guard the Œil's dig site. |
| 3 | The two neutral relics are a human prototype (Prisme Halden) and a pure older artefact (Œil du Dormeur); the Prisme's hidden world power awakens the Œil (the « reactivates another dormant relic » case). |
| 4 | Every relic has one hidden power; hidden drawbacks were avoided so players are not punished blindly (drawbacks are always visible). |
| 5 | Chain gates: Boussole, Cœur, Clé and Encensoir from Act I (Encensoir only from Autel des cendres); Prisme from `labs` ≥ 2; Œil from `sleepers` ≥ 3. |
| 6 | Excavation chains grant their last fragment from the dig event even when no copy is left; the consolation is plasma 500 + water 100. |
| 7 | 34 site events + 6 trouvailles = the « ~40 site events » of the decision; chain step scenes (≈ 31) are counted with the chains, not in the 40. |
| 8 | Guardian strengths in the relic table are tier-free absolute numbers, to be tuned with the combat simulator before release. |
| 9 | Story quests reward resources only and start at chain start (049); `story:fragment_count:<arc>` is a state metric listed by 052 and answered by 049's `StoryStatePort.fragmentCount`. Story world event thresholds (300 fragments, 1 000 resolved events) assume a few dozen active players and need tuning. |
| 10 | Quest and story event texts live in server content files next to the definitions (`#content/quests/story-texts`, `#content/world-events/story-texts`) and reach the web through the API (052 `ObjectiveView.story`, 053 `WorldEventView.story`); the web never imports content. |
| 11 | **Build order**: this pack has no migration and comes after 050 and before 053; `STORY_EVENTS` is data that stays unread until 053 ships. |
