# Possum Post: design and build contract

A portrait browser autobattler. You are a possum mail carrier walking a dangerous route, one day at a time.
You collect postage stamps (skills), fights resolve by themselves, and one button, **Play Dead**, is yours to time.

Genre reference: day-by-day roguelite autobattlers. Background research: `docs/capybara-go-research.md`.
We share genre conventions only. Never copy names, event texts, tuning tables or screen layout from that game.

## 1. Pillars

1. **The draft decides the run.** Permanent power is capped and small. Stamps and set bonuses are the power.
2. **No dead taps.** Quiet days pass by themselves in a short walking montage. The game stops only for a fight, a choice or a reward.
3. **You can see trouble coming.** The next days are visible on the route strip and the boss trait is shown from day 1.
4. **One meaningful button in combat.** Heavy attacks are telegraphed. Play Dead makes them miss.
5. **Losing pays.** Coins are earned per day survived and always kept.
6. No energy, no ads, no paid anything, one currency (coins).

**Tone:** deadpan, kind, bureaucratic postal humour. The possum is calm and polite in absurd danger. Short sentences.
No sarcasm at the player, no memes, no emoji, no exclamation-mark spam. Text lines at most ~140 characters.

## 2. Tech

- Vanilla JS ES modules in `src/`, no framework, DOM + CSS + Web Animations API. No canvas requirement.
- `build.mjs` uses esbuild to bundle `src/main.js` to `dist/game.js` (IIFE) and `css/main.css` to `dist/game.css`. `index.html` loads those with relative paths, so it must work both from a static server and by double-clicking (file://). Therefore: no fetch() of local files, no module scripts in index.html, no absolute URLs, no CDN. The font is copied locally from `@fontsource-variable/grandstander`.
- `src/core` and `src/data` are pure logic: no DOM, no Date.now, no Math.random. All randomness goes through `rng.js`. They must run in Node.
- Tests: `node --test tests/`. The whole suite must finish in well under a minute.
- State is plain JSON so it can be saved.

### File ownership

| Area | Files |
|---|---|
| battle | `src/core/rng.js`, `src/core/battle.js`, `src/data/stamps.js`, `src/data/enemies.js`, `src/data/companions.js`, `src/data/gear.js`, `tests/battle.test.mjs` |
| run | `src/core/run.js`, `src/core/meta.js`, `src/data/events.js`, `src/data/chapters.js`, `src/data/upgrades.js`, `tests/run.test.mjs`, `tools/sim.mjs` |
| stage | `src/ui/stage.js`, `src/ui/fx.js`, `src/audio/audio.js`, `css/stage.css`, `tools/stage-demo.html` |
| screens | `index.html`, `build.mjs`, `package.json`, `src/main.js`, `src/ui/app.js`, `src/ui/dom.js`, `src/ui/screens/*.js`, `css/main.css`, `css/app.css`, `css/tokens.css` |
| lead | `src/data/assets.js`, `assets/**`, `docs/**` (read only for everyone else) |

Only touch files in your own area.

## 3. Numbers

### Hero base stats
`{ maxHp:120, atk:14, def:4, crit:0.05, critDmg:1.6, combo:0.05, counter:0.05, lifesteal:0 }`

Each in-run level: +6% max HP (of base, also healed), +5% ATK (of base), and one stamp draft.
Aim for 8 to 10 level-ups in a full 25-day route, plus elite and event picks (about 12 to 15 stamps in total).

### Damage
`raw = atk * mult * (1 + bonuses) * variance(0.92..1.08)`; crit multiplies by critDmg; `final = max(1, round(raw * 100 / (100 + def * 3) * dmgTakenMult))`. Shield absorbs first.

### Round order
Each `battle.next()` resolves ONE beat and returns its events. Beats per round:
1. **round**: round counter, burn ticks, regen, periodic shields, Bulk Mail / Mail Storm letters, Play Dead charge recovery, and enemy intents for this round (telegraph heavies).
2. **hero**: if zip >= 100, Special Delivery (default 3.0x ATK to the front enemy, 1.0x to the others, zip resets to 0); otherwise a basic attack (1.0x) on the front living enemy, then letters, then combo rolls (0.6x each; the chance halves after each success; at most 4). Basic attack +25 zip, each combo +10, each hit taken +8.
3. **companion**.
4. **enemy** (one beat per living enemy, in order): normal attack, heavy attack or trait action. After each hit taken, the hero may counter (0.7x; at most one per enemy beat).
A beat for a dead or skipped actor is skipped silently: `next()` moves on to the next real beat. Deaths are reported as they happen. The battle ends at once when one side is gone.

After round 15 (25 for bosses) **overtime** begins: every enemy gains +20% ATK per round. There is no automatic loss.

### Play Dead
- Starts with 1 charge, max 2, +1 every 4 rounds. Usable any time the battle is running and the hero is not already playing dead.
- Lasts until the end of the current enemy phase (if this round's enemy phase is already over, until the end of the next one). The hero still attacks on its own beat (it peeks), so the button never costs damage.
- While playing dead: heavy attacks **miss** and the attacker is **fooled** (takes +50% damage until the end of the next round); normal attacks deal 50%. Using it always heals 4% max HP.
- A setting "Auto Play Dead" uses it automatically on heavies with a 65% success rate, so the game stays playable hands-free. Manual play is better on purpose.

## 4. Stamps (30)

Rarities: `standard` (weight 68), `priority` (27), `golden` (5 in normal drafts from day 8; guaranteed one in elite drafts). Ranks 1 to 3; drawing an owned stamp raises its rank; rank-3 stamps leave the pool. An owned stamp is 1.6x as likely to be offered, so builds come together.
Values below are rank 1/2/3.

| id | name | family | rarity | effect |
|---|---|---|---|---|
| papercut | Paper Cut | airmail | standard | Attacks also toss 1/2/3 letters (30% ATK each) |
| tailwind | Tailwind | airmail | standard | Letters deal +30/60/90% damage |
| bulkmail | Bulk Mail | airmail | priority | Every round, toss 2/3/4 letters at random enemies |
| window | Window Envelope | airmail | priority | Letters can crit, with +10/20/30% crit chance |
| mailstorm | Mail Storm | airmail | golden | Every 3rd round, 8/10/12 letters rain on random enemies |
| doubleknock | Double Knock | express | standard | +12/20/28% combo chance |
| rushhour | Rush Hour | express | standard | +25/45/65% zip gain |
| seconddelivery | Second Delivery | express | priority | Combo hits deal +35/70/105% damage |
| signature | Signature Required | express | priority | Special Delivery deals +50/100/150% damage |
| sameday | Same-Day Service | express | golden | Special Delivery refunds 30/40/50 zip and is followed by a guaranteed combo |
| corners | Sharp Corners | fragile | standard | +8/14/20% crit chance |
| roughly | Handle Roughly | fragile | standard | +30/55/80% crit damage |
| glass | Glass Envelope | fragile | priority | +30/50/70% ATK, but -15% max HP |
| thissideup | This Side Up | fragile | priority | Your first hit each fight always crits and deals +100/175/250% |
| shatter | Shatterproof, Allegedly | fragile | golden | Crits strike again for 40/60/80% |
| bubblewrap | Bubble Wrap | insured | standard | Start each fight with a shield of 12/20/28% max HP |
| soup | Soup Voucher | insured | standard | Heal 2/3.5/5% max HP every round |
| cardboard | Reinforced Cardboard | insured | standard | +5/9/13 DEF and +8/14/20% max HP |
| moneyback | Money-Back Guarantee | insured | priority | Heal for 8/13/18% of damage dealt by attacks |
| coverage | Full Coverage | insured | golden | Every 4th round gain a 15/20/25% shield; +25% damage while shielded |
| drippy | Drippy Seal | waxseal | standard | Attacks add 1/2/3 burn |
| wick | Extra Wick | waxseal | standard | Burn deals +35/70/105% damage |
| museum | Wax Museum | waxseal | priority | Burning enemies deal 8/14/20% less damage |
| flammable | Flammable Contents | waxseal | priority | Fights start with 2/4/6 burn on every enemy; burn spreads when its victim falls |
| royalseal | Royal Seal | waxseal | golden | Special Delivery makes all burn explode for 150/225/300% of its next tick, keeping the stacks |
| stagefright | Stage Fright | deadletter | standard | Play Dead heals +10/16/22% max HP |
| returned | Return to Sender | deadletter | standard | +12/20/28% counter chance |
| postmortem | Post-Mortem | deadletter | priority | After fooling an enemy, your next attack deals +100/170/240% |
| extrastiff | Extra Stiff | deadletter | priority | +1 max Play Dead charge and +1 at the start; recovers every 3/3/2 rounds |
| certified | Certified Deceased | deadletter | golden | Once per route, survive a killing blow with 30/45/60% HP |

**Burn:** each stack deals 9% of hero ATK per round, ignores DEF, loses 1 stack per tick, max 20 stacks.

### Families and set bonuses (count distinct stamps owned)

| family | label | colour | 2 stamps | 4 stamps |
|---|---|---|---|---|
| airmail | Air Mail | #6FB3D9 | +1 letter per attack | Letters +50% damage |
| express | Express | #E4574C | +10% combo | Start fights with 50 zip |
| fragile | Fragile | #F09AAE | +8% crit | +50% crit damage |
| insured | Insured | #7DB08A | +10% max HP | Take 12% less damage |
| waxseal | Hot Wax | #EE9B45 | +1 burn per attack | Burn ticks twice a round (loses 1 stack in total) |
| deadletter | Dead Letter | #9C8CC4 | +1 starting charge | Fooled enemies also skip their next turn |

## 5. Enemies

Chapters: 1 Sunny Lane (`bg_lane`), 2 Soggy Marsh (`bg_marsh`), 3 Frostpeak Pass (`bg_frost`), 4 Night Shift (endless, unlocked by clearing 3; mixes all enemies and backgrounds with a night tint).

| id | name | ch | role | trait |
|---|---|---|---|---|
| chompbox | Chompbox | 1 | common | Balanced; heavy bite every 3rd turn |
| hedgefund | Hedge Fund | 1 | common | Sturdy; heals 6% on its turns; heavy every 4th; drops extra coins |
| sprinkler | Lawn Sprinkler | 1 | common | Three weak hits per turn; no heavy |
| doghouse | Doghouse Doug | 1 | elite | Starts with a 30% HP shell; heavy every 3rd turn |
| binsworth | Inspector Binsworth | 1 | boss | Confiscates a random stamp for 2 rounds, every 4 rounds; heavy "DENIED" every 3rd turn |
| brollybat | Brolly Bat | 2 | common | Blocks the first hit against it each round |
| newtspaper | Newtspaper | 2 | common | Bad News: its hits lower hero ATK 4% (max 5 stacks, this fight) |
| puddle | Puddle Fiend | 2 | common | 20% dodge; heavy every 4th |
| luggage | Lost Luggage | 2 | elite | Heals for 35% of damage it deals; heavy every 3rd |
| bathilda | Duchess Bathilda | 2 | boss | Bubble bath: 12% shield every 3 rounds; cannonball heavy every 4th hits very hard |
| snowgrump | Snow Grump | 3 | common | Chills the companion (skips its next turn) every other turn |
| prickicle | Prickicle | 3 | common | Reflects 12% of basic attack and combo damage |
| sledgoat | Sled Goat | 3 | common | Attacks twice per turn below 50% HP; heavy every 4th |
| yak | Yakety Yak | 3 | elite | Heavy every 2nd turn |
| undeliverable | The Undeliverable | 3 | boss | Returns once at 40% HP with +25% ATK; its curse lowers healing by 40%; heavy every 3rd |

Enemy base stats belong in `enemies.js` as multipliers on a day curve: `hp = base.hp * curve(day, chapter)`. Fights have 1 to 3 commons, elites and bosses fight alone. Heavy multiplier 2.4 (boss 2.8).

### Difficulty targets (checked with `tools/sim.mjs`)
A decent drafting bot (prefers owned families), with Play Dead used correctly on 75% of heavies:

| | no upgrades | about half of the upgrades | all upgrades and good gear |
|---|---|---|---|
| Ch 1 clear rate | 35-50% | 65-80% | 90%+ |
| Ch 2 | 8-20% | 40-55% | 70-85% |
| Ch 3 | under 8% | 20-35% | 50-65% |

Never pressing Play Dead should cut clear rates by roughly a third or more. No single family should be over 1.6x as strong as the weakest. A chapter 1 loss should usually come after day 9. An average normal fight lasts 3 to 6 rounds, an elite 6 to 10, a boss 8 to 14.

## 6. Route

25 days per chapter. Day 9 and 17 are elites, day 25 the boss, day 16 and 24 are camps, days 6, 13 and 21 are **forks**. The other days are roughly 9 fights, 5 events, 5 quiet, never 2 events in a row, day 1 quiet, day 2 always a fight, day 3 always an event, and no more than 2 quiet days in a row.

A **fork** offers two visible paths, for example "Bramble shortcut: harder fight, extra stamp draft" or "Long way round: heal 20%". Five or six fork options, two offered.

Endless repeats a 12-day pattern with an elite on day 6 and a boss on day 12 of each lap, and rising scaling.

**Coins:** 4 per day survived, 6 per fight, 25 per elite, 60 per boss, 80 first clear, multiplied by Big Tips. Coins found or spent in events are the same wallet for that route (`run.coins`), banked at the end whatever happens.

### Events (14)
Every option shows its effect and odds before you choose. Art key in brackets.

1. Campfire [npc_campfire]: rest (heal 35%) or sharpen your letters (rank up a random owned stamp). This is also the camp.
2. Snack machine [npc_vending]: pay 15 coins; 50% heal 30%, 35% +8% ATK, 15% it eats the money.
3. Retired postman tortoise [npc_tortoise]: pick 1 of 2 blessings (stat boosts).
4. Fox notary [npc_fox]: sign for a golden stamp draft, permanently (this route) -20% max HP. Or decline politely.
5. Wishing well [npc_well]: toss 10 coins (60% small boost) or 40 coins (90% a priority draft).
6. Lost parcel [npc_parcel]: open it (random: coins 40 / fight / heal) or carry it; carrying it pays off 4 to 7 days later as "Parcel delivered" with a stamp draft.
7. Beetle peddler [npc_beetle]: buy a stamp of 3 (20/35/80 by rarity) or a sandwich (heal 40%, 20 coins).
8. Badger collector [npc_badger]: trade one random standard stamp for a priority one, or have it appraised (+20 coins).
9. Crooked signpost [npc_signpost]: skip 1 day ahead without it counting as rest, or explore (50% coins, 50% fight with double XP).
10. Sleeping mailbox [en_chompbox]: sneak past (70%, otherwise it attacks first) or fight it for double XP.
11. Rainstorm [npc_signpost]: push on (-12% HP, +XP) or shelter (heal 10%).
12. Form 27-B [npc_fox]: fill it in honestly (+10% DEF and max HP), creatively (50% priority draft / 50% -10% HP).
13. Tortoise asks for help [npc_tortoise]: give 25 coins, returned as 70 at the end of the route if you clear it; or carry his bag (+ATK).
14. Very quiet picnic [npc_campfire]: eat (heal 25%), pack for later (one free reroll), or nap (Play Dead: +1 starting charge for the next 3 fights).

## 7. Between routes

**Upgrades**, costs 60/110/180/270/380 per level unless noted: Sturdy Boots (+5% max HP per level, 5), Stronger Arm (+4% ATK, 5), Thicker Coat (+1.5 DEF, 5), Second Look (+1 reroll per route, 3, costs 100/220/400), Early Bird (start with a free standard draft; level 2: priority; costs 150/400), Big Tips (+10% coins, 5).

**Gear**: 3 slots, found as elite and boss drops (elite 50%, boss 100%, first elite ever 100%). Duplicates add a star (max 5). Bonuses per star:

| id | name | slot | per star |
|---|---|---|---|
| cap | Regulation Cap (owned from the start) | hat | +3% max HP |
| cone | Traffic Cone | hat | +3% ATK |
| beanie | Propeller Beanie | hat | +6% zip gain |
| satchel | Standard Satchel (owned from the start) | bag | +1 DEF |
| cart | Wheelie Cart | bag | +8% letter damage |
| lunchbox | Lunchbox | bag | Heal 2% after each fight |
| rubberband | Lucky Rubber Band | charm | +2% combo |
| bell | Bicycle Bell | charm | +2% crit |
| sparetail | Spare Tail | charm | Play Dead heals +3% |

**Companions** (bring one):

| id | name | ability | unlock |
|---|---|---|---|
| snail | Rush the Snail | 0.25x hit; every 3rd round gives a 10% shield | from the start |
| hedgehog | Pins the Hedgehog | Throws 3 pins, 0.16x each | clear chapter 1 |
| moth | Wick the Moth | 0.2x hit and 1 burn each round | clear chapter 2 |
| mole | Digsby the Mole | 0.25x hit; stuns an enemy every 4th round (bosses: 5th, not on a heavy turn); +15% coins | defeat 5 elites in total |

**Album:** all 30 stamps, greyed until first collected, with set bonuses.

## 8. API contract

### rng.js
`createRng(seedOrState)` returns `{ next(), int(min,max), chance(p), pick(arr), weighted([[weight,value],...]), shuffle(arr), get state(), set state(n) }`. mulberry32. `hashSeed(string)`.

### Data modules
- `stamps.js`: `STAMPS` (array of `{id,name,family,rarity,values:[..],desc(rank)->string}`), `STAMP_BY_ID`, `FAMILIES` (`{id,label,color,two,four}` with bonus texts), `RARITIES`, `familyCounts(ownedStamps)`.
- `enemies.js`: `ENEMIES` by id: `{id,name,role,chapter,traitText,img}`; `makeEnemy(id, day, chapterId, mods)` returns a battle-ready spec.
- `companions.js`: `COMPANIONS`; `gear.js`: `GEAR`, `GEAR_SLOTS`.
- Image keys live in `assets.js`: `img(key)` returns a relative URL. Keys: `hero_idle|throw|dead|hurt|cheer`, `comp_<id>`, `en_<id>`, `npc_<name>`, `bg_<name>`, `st_<stampId>`, `gear_<id>`, `ic_coin|heart|atk|def|reroll|letter|bigparcel|wax|bolt`, `logo`. Placeholder files exist for every key from the start; final art replaces them under the same names. Hero and companions face right, enemies face left. Sprites are transparent WebP trimmed to their content; feet are at the bottom edge.

### battle.js
```js
const battle = createBattle({
  hero,        // {hp, maxHp, atk, def, crit, critDmg, combo, counter, lifesteal, ...extra mods from gear/run}
  stamps,      // [{id, rank}]
  companion,   // companion id or null
  enemies,     // specs from makeEnemy
  rng,
  isBoss,      // affects overtime
  autoPlayDead,// boolean
  reviveAvailable, // boolean, for Certified Deceased
  bonusCharges,    // number
});
battle.state      // live, read-only for the UI: {round, over, result, hero:{hp,maxHp,shield,zip,charges,maxCharges,playingDead,atkDebuff}, companion, enemies:[{uid,id,name,hp,maxHp,shield,burn,fooled,stunned,intent:'normal'|'heavy'|'trait',alive}], stats:{dealt, taken, healed, fooledCount, bySource:{}}}
battle.next()     // -> BattleEvent[] for one beat ([] once over)
battle.canPlayDead(); battle.playDead() // -> BattleEvent[] (empty if not allowed)
battle.setAutoPlayDead(bool)
battle.revived    // true if the once-per-route revive was used
```
`computeHeroStats({base, level, upgrades, gear, stamps, runMods})` in battle.js is the single source of truth for final stats (used by run.js and the UI).

**BattleEvent** = `{t, ...}`. `who`/`to` are `'hero'`, `'companion'` or an enemy uid (`'e0'`...). Every event that changes HP, shield, burn, zip or charges carries the new value, so the UI never recomputes.
```
{t:'round', n, overtime}
{t:'telegraph', who, name}                       heavy is coming this round
{t:'act', who, kind:'basic'|'combo'|'counter'|'letter'|'special'|'heavy'|'multi'|'pin'|'companion', to, count}
{t:'hit', who, to, kind, dmg, crit, blocked, hp, shield}     hp/shield = target's new values
{t:'miss', who, to, reason:'dodge'|'block'|'playdead'}
{t:'burn', to, stacks}                           stacks changed
{t:'burnTick', to, dmg, hp, shield, stacks}
{t:'explode', to, dmg, hp, shield}               Royal Seal
{t:'heal', to, amount, hp, source}
{t:'shield', to, amount, shield, source}
{t:'zip', value}
{t:'charge', value, max}
{t:'playdead', on:true|false}
{t:'fooled', who}                                 {t:'unfooled', who}
{t:'stun', who}                                   {t:'skip', who, reason}
{t:'confiscate', stampId, rounds}                 {t:'restore', stampId}
{t:'debuff', to, stat, stacks}
{t:'reflect', to, dmg, hp, shield}
{t:'revive', who, hp}                             hero (Certified Deceased) or The Undeliverable
{t:'death', who}
{t:'end', result:'win'|'lose'}
```

### run.js
A run is plain JSON. All functions mutate `run` and return `{ok, ...}`.
```js
newRun({chapterId, meta, seed})   // -> run
run = { v, seed, rngState, chapterId, day, length, route:[{day,kind}], phase, coins, rerolls,
        level, xp, xpNext, hp, stamps:[{id,rank}], mods:{...}, companion, gear, upgrades, reviveUsed,
        event, fork, draft, encounter, log:[{day,icon,text}], tally:{kills,elites,bosses,fooled,daysSurvived}, result }
// phase: 'travel' | 'event' | 'fork' | 'battle' | 'draft' | 'ended'
heroStats(run)                    // final stats, from computeHeroStats
travel(run)                       // walks to the next day that needs the player; returns {ok, passed:[log lines for quiet days], day, kind}
previewRoute(run, n)              // next n days [{day, kind, label}]
run.event  = {id, title, img, text, options:[{id,label,detail,disabled}]}
chooseEvent(run, optionId)        // -> {ok, outcome:{title,text,good:true|false|null}, next phase set}
run.fork   = {options:[{id,label,detail,icon}]};  chooseFork(run, index)
startBattle(run, {autoPlayDead})  // -> battle (from run.encounter)
finishBattle(run, battle)         // -> {ok, won, xp, coins, levelUps, gearDrop}
run.draft  = {source:'level'|'elite'|'event'|'shop'|'fork', options:[{id,rank,isNew,rarity}], canReroll}
pickStamp(run, index); rerollDraft(run); skipDraft(run)   // skipping pays 12 coins
abandonRun(run)
```
Several drafts can queue up; `run.draft` is always the current one, and `phase` stays `'draft'` until the queue is empty.

### meta.js
```js
defaultMeta(); loadMeta(storage); saveMeta(storage, meta); loadRun(storage); saveRun(storage, run); clearRun(storage)
buyUpgrade(meta,id); upgradeCost(meta,id); equip(meta,slot,id); setCompanion(meta,id)
applyRunResult(meta, run)  // -> {coins, breakdown:[{label,amount}], unlocks:[{kind,id,name}], gear:[{id,stars}], newBest, firstClear}
meta = {v, coins, upgrades:{}, gear:{owned:{id:stars}, equipped:{hat,bag,charm}}, companion, companions:[], cleared:{}, best:{}, album:{}, stats:{}, settings:{sound,music,speed,autoPlayDead,reducedMotion}, seenTutorial}
```
`storage` is any `{getItem,setItem,removeItem}`; corrupted or missing data must fall back to defaults and never throw.

### stage.js
```js
const stage = createStage(container, {audio, getSettings});
stage.setScene({bg, night, companion})          // hero + companion on the left
stage.setEnemies(enemiesState) ; stage.clearEnemies()
stage.setHero({hp,maxHp,shield,zip})
stage.showNpc(imgKey) ; stage.hideNpc()
stage.walk(ms)          // Promise; parallax walk with hop animation
stage.play(events)      // Promise; animates one beat in order at the current speed
stage.setSpeed(1|2|4)
stage.setPose('idle'|'throw'|'dead'|'hurt'|'cheer')
stage.celebrate() ; stage.defeat()
stage.destroy()
```
`audio`: `{unlock(), play(name), music(name|null), setSound(b), setMusic(b)}`, fully synthesised with WebAudio, no files.

## 9. Look and layout

**Art direction (approved Style A):** wobbly bold black ink outlines, flat soft pastels, blobby shapes, deadpan faces.

**Concept: everything is mail.** Do not imitate the reference game's layout (scene above cream cards on a dark panel, green level hexagon, green/red pill button, orange ribbon with stacked skill cards, skull day-tracker).

- Portrait column, max 480 px wide, full height (`100dvh`), centred on desktop over a quiet patterned sorting-room backdrop. Must work from 340x600 to desktop.
- **The scene is a giant postage stamp:** the stage sits in a white frame with perforated edges, taking about the top half. Chapter name and day are printed on it like a stamp denomination ("DAY 7").
- **Route strip** under the stamp: a dotted line with small postmark circles for the next days (icon per kind), the possum's cap marking today, boss at the end. Tapping it opens the boss trait.
- **Lower half: the delivery sheet,** a sheet of pale blue-white paper with an air-mail striped edge. Travel log lines appear as short typed entries; events are postcards that slide onto it; fork options are two envelopes.
- **Main button:** a chunky rubber stamp in postal blue labelled "Onward". Pressing it squashes and leaves an ink mark.
- **Draft:** an envelope addressed to the possum, three real-looking stamps side by side at its top edge (perforated edge, family colour, art, name, rank as postmarks), effect text beneath the selected or hovered one and under each on wider screens; picking one thumps a cancellation mark on it. Show set progress ("Air Mail 2/4") and what changes from the current rank.
- **Battle:** the delivery sheet shows the big **Play Dead** button with its charge pips, speed control (1x, 2x, 4x), owned stamps as a small sheet, and a zip meter. When a heavy is telegraphed, the enemy shakes and shows a "!" stamp, and the button pulses. On very small screens everything still fits without scrolling.
- **Home (the post office):** `bg_office` scene with the possum and companion, chapter picker as a pinned route card, and pigeonhole buttons for Upgrades, Gear, Album, Settings, and a "?" for How to play. Resume card if a run is saved.
- **Results:** a delivery receipt that prints line by line: days, kills, coins, unlocks.

**Tokens:** ink `#1B1A1F`, paper `#F4F8FA`, sheet line `#C9D8E2`, sky `#C5EBE8`, postal blue `#3F5F8A`, coral `#E4574C`, sage `#7DB08A`, lavender `#B9B0C6`, sand `#F0D7A7`. Ink outlines 2.5 to 3 px on interactive things with slightly irregular border radii. Flat fills, no glossy gradients, no blur-glass. Shadows are flat offset ink or none.
**Type:** Grandstander variable for everything; tabular numbers where they change. Body at least 14 px, tap targets at least 44 px.
**Motion:** squash and stretch, anticipation, 2-frame pose swaps; hits push and shake a little. Respect `prefers-reduced-motion` and the setting.
**Access:** real buttons, visible focus, keyboard: Space/Enter main action, D Play Dead, 1/2/3 choices, S speed. `aria-live` for outcomes. Text contrast at least 4.5:1.

## 10. First run and tutorial

A new save opens on "Your first day", with the rest of the office closed until practice is done or skipped.

**Practice walk** (`newTrainingRun` in `core/run.js`, days in `data/training.js`): five fixed days, one idea each. It uses a fresh, un-upgraded possum, is never saved, never touches records, cannot be lost with any choice, and pays 60 coins once: exactly one first upgrade.

| Day | Teaches |
|---|---|
| 1 | Goal, health, the road strip, Onward |
| 2 | Fights play themselves (no buttons shown), zip, shield, first stamp |
| 3 | Meeting somebody: read both answers, pick one |
| 4 | Red mark, Play Dead, fooled; second stamp makes a family pair |
| 5 | The same again without a pause, uses, fight speed |
| Office | Spend the coins on an upgrade, then what a real route is |

**Rush the Snail** says it all (`ui/tutor.js`) through one spotlight bubble (`ui/guide.js`). One thing lit, one idea, about 25 words. Only the bubble or the lit thing can be pressed. Every bubble has a way out.

**On real routes** each new thing gets one tip, once per save: heavy hit, missed heavy, group, elite, boss, confiscated stamp, fork, rank up, low health, first loss, first gear, new companion.

**Words:** player text says attack, defence, health, use and swap, never ATK, DEF, HP, charge or reroll. `data/words.js` explains the special words under stamps, under events and in How to play (the "?" at the office, and the pause menu).

**Checks:** `tools/tutorial.mjs` plays it like a new player and photographs every step; `tools/tutorial-edges.mjs` covers skipping, reloading, keyboard and a waiting route; `tests/training.test.mjs` plays every choice.
