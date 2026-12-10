# Design review wanted: touch controls and the first ten floors of a phone Pokémon game

## What I'm asking

Read this as a game designer with no stake in the choices. I want the design attacked: where a first-time player gets confused, where two rules collide, what is missing. Rank what you find by how likely it is to hurt a new player. Say when you are reasoning from general principle and when from something in this brief. Don't rewrite the design. Say what is wrong and what you would test.

Questions are at the end. Read the facts first.

## The game

"Victory Road: Kanto (BETA)" is a browser game for a phone held upright, played mostly with one thumb. It is a top-down, real-time arena fight with pixel-art Pokémon from the Kanto games. The full plan is 100 floors. The playable slice is floors 1 to 10, ending at the gym leader Brock. Between floors the player picks a door, shops at a Mart, and from floor 6 catches Pokémon.

It has more than one fighting style. This brief covers one: **Trainer mode**. You are the trainer and your Pokémon fights beside you.
- Your Pokémon attacks on its own with its first Normal-type damaging move (the "automatic" move).
- **Dodge:** a foe's dodgeable blow is announced by a ring closing round your Pokémon. You tap near your Pokémon as the ring closes.
- **Call a move:** one gesture per move (below).
- You also use potions and Poké Balls, and tap a Pokémon in the top bar to swap it in.

Another style, with tappable move cards and no gestures, is out of scope.

## The problem being fixed

An earlier version tied a gesture to a move's TYPE: one shape for Fire, another for Water, and so on, a long list. So the same shape did different things on different Pokémon. Swapping Pokémon mid-fight changed what your hands meant. Where you drew also helped pick the move, and overlapping shapes on a busy screen were unclear.

## The redesign (agreed; built; not yet played by a person on a phone)

1. **One stroke per gesture, and it fires on lift.** No two-stroke shapes, no waiting.
2. **Where you draw only aims.** It never chooses which move you get.
3. **A move belongs to a ROLE, and each role has one fixed gesture on every Pokémon.** Colour (a tint on the move's tablet) shows type. Shapes no longer mean types.
4. **One move per role per Pokémon.** A stronger move of the same family is an upgrade and replaces the old one. A different move of the same role is a swap, and the player chooses. A new role means choosing something to forget. *This rule is not built. It matters after floor 10 and will be decided with playtest data.*
5. **Floors 1 to 10 are a tutorial on rails.** Kits are scripted per Pokémon and per floor, not taken from level-ups. There are no forget-a-move prompts before Brock.

| Role | Gesture | Moves in floors 1 to 10 |
|---|---|---|
| Quick strike | **tap a foe** that is far from your Pokémon; it runs up and uses the move | Vine Whip, Metal Claw, Bite, Quick Attack, Fury Attack, Rapid Spin, Astonish, String Shot |
| Shot | line toward a foe | Ember, Poison Sting, Twineedle |
| Spread | V (a wider V hits more foes for less damage each) | Razor Leaf, Bubble, Magnitude |
| Self | circle | Withdraw, Harden, Defense Curl, Focus Energy |
| Weaken | curl (provisional) | Growl, Tail Whip, Leer, Mud Sport |
| Spot | hourglass, drawn where it should land (provisional) | Rock Throw, Sand Attack |
| Vanish | W | Fly (nothing uses it before Brock) |
| Beam | press and hold, then a line | **not built**; no move needs it before floor 10 |

**Rules and details a reviewer should know:**
- **Dodge against lunge.** If a ring is closing and your tap lands within 90 px of your own Pokémon, it is a dodge. A tap on a foe farther away calls the Quick strike.
- **Each move recharges on its own.** Its card greys with a timer, and a call during recharge says NOT READY.
- **Spot moves.** The hourglass goes to bare floor only if no foe is within a fairly large radius of where you drew it. Otherwise it aims at that foe. In practice it nearly always targets a foe.
- **The circle has two jobs.** It calls your Self move. While a "flare" is coming (a heavy blow that cannot be dodged), the circle is a block instead. It uses a guard move (Withdraw, Harden, Defense Curl) if you have one. If not, it is a generic brace that halves the blow, with its own recharge.
- **Automatic attack.** Only the kit's basic Normal damaging move is automatic. Other Normal tap moves (for example Quick Attack) are called by the player.
- **Teaching.** On floors 2 to 4 the foes harden against the automatic attack until the newly taught move has been used once. This was added after a playtester finished a floor without ever using the new move.

**Evidence, and its limits.** A study drew 400 synthetic thumb strokes per shape and measured how often the recogniser got it right. The recogniser only has to tell apart the shapes on the current bar (up to four). I tested all 15 four-shape combinations of the six shapes (line, V, circle, curl, hourglass, W): 100% on an "ordinary" simulated thumb and 96.8% on a "sloppy" one. The old six scored 99.2% and 91.9%. The worst pair is line against curl (3.0% confused on the sloppy thumb). V against W confuses 0.3% on the ordinary thumb and 1.5% on the sloppy one. **These are synthetic strokes. There is no real-thumb data for the new shapes yet, and V against W is the pair I trust least.**

## Floors 1 to 10 as they are now

One rule from the designer: **one new thing per early floor.** A starter learns its moves by clearing floors 1, 2 and 3. Its games' level-up moves are held back until level 13.

| Floor | Where | New for the player |
|---|---|---|
| 1 | Route 1, wild pack | The dodge ring only. The Pokémon fights by itself; the starter has only its automatic move. |
| 2 | Viridian Forest, tall grass | The first called move. Charmander's fire sets the grass alight. The Mart opens after this floor (potions). |
| 3 | Route 22, ledges | The second called move. |
| 4 | Viridian Forest | The status move. Metapod and Kakuna Harden. Flares begin, so the circle matters. |
| 5 | Route 22, rival Blue | A test, nothing new. Poké Balls arrive after it (five from Oak). |
| 6 | Route 2, Geodude and Rattata | Catching, and swapping in a caught Pokémon. |
| 7 | Viridian Forest | Swarms. The first swarm door is guaranteed here. Crowd moves (the V, or Charmander's grass fire) are the answer. |
| 8 | Route 2, Sandshrew and Ekans | Cover: tap a glowing rock to hide from shooting foes. |
| 9 | Pewter outskirts, Diglett and Geodude | Boulders. A Geodude's roll into a boulder is the Brock lesson. |
| 10 | Pewter Gym | Brock: Geodude, then Onix. |

**Starter kits on arrival** (each also has its automatic Tackle or Scratch):
- Bulbasaur: Vine Whip (tap), then Razor Leaf (V), then Growl (curl).
- Charmander: Ember (line), then Metal Claw (tap), then Growl (curl).
- Squirtle: Bubble (V), then Bite (tap), then Withdraw (circle).

So only Squirtle has a real Self move at floor 4. The others meet flares with the generic brace.

**Caught Pokémon (floors 6 to 9)** start with 2 moves. The third comes after the next floor won, and the fourth two floors later. At most 4, never a prompt.
- Rattata: Tackle + Quick Attack, then Tail Whip, then Focus Energy.
- Weedle: Poison Sting + String Shot (stays at 2 and evolves).
- Kakuna: Harden + Poison Sting (stays at 2 and evolves).
- Beedrill: Tackle + Fury Attack, then Focus Energy, then Twineedle.
- Sandshrew: Scratch + Defense Curl, then Rapid Spin, then Magnitude.
- Ekans: Wrap + Poison Sting, then Leer, then Bite.
- Diglett: Scratch + Magnitude, then Astonish, then Growl.
- Geodude: Tackle + Defense Curl, then Rock Throw, then Mud Sport.

Evolution (Weedle to Kakuna at level 7, Kakuna to Beedrill at level 10) keeps what the Pokémon knows and adds the new species' start moves, up to 4. A catch on floor 6 has 4 moves by Brock. A catch on floor 9 has 3 at most.

**What changed in the floors between 2 and 5 December**, in case you see an older description:
- The "one new thing a floor" schedule above replaced the earlier teaching order. The Mart's stock grows with it.
- There is no swarm door before floor 7 and no Poké Ball prize before catching opens.
- Swarms before Brock were made winnable for a lone starter (smaller waves, milder leaders). Bot runs had found floors 6 and 7 close to unwinnable.
- Foes take turns pressing an attack, so only a few press you at once.
- Brock was reworked. From Onix's arrival the arena floor starts to give way (slabs crack, then fall, up to 8 holes), and the finish is to get Onix's lunge to run into a hole. This replaces an earlier version where holes came only in the last phase.
- Scripted catch kits (above) are new.
- HP carries between floors. A lost Blue or Brock fight retries from the room before.

**Known gaps.** Floor 1 can be won with no input at all. V against W is not checked on a real thumb. The 90 px dodge range and the Spot aim radius have not been tried on a phone. The Beam role and the swap/upgrade rule are designed but not built, because nothing before Brock needs them. Bot runs reach Brock about 4 times in 5 (19 of 24 after the change, 20 of 24 before). That is within noise, and balance has not been tuned.

## Questions

1. **Collisions.** What will go wrong first? Look at tap-to-lunge against tap-to-dodge on a small screen, five drawn shapes plus a tap on one thumb, the hourglass as a "place it on the floor" gesture that mostly aims at a foe, and the circle meaning both "Self move" and "block a flare".
2. **One move per role.** Is this sound once a team grows over many floors, or does it flatten variety (a Pokémon can never carry two shots)? What would you change before it is built?
3. **The tutorial.** Is one new thing per floor, with scripted kits, too thin or too rigid? Is anything taught too early or too late? Where would a first-time player quit: floor 1 (nothing to do but dodge), floor 4 (status move, flares and the circle at once), or elsewhere?
4. **The shape set.** Six gestures plus a tap. Is that too many for a phone? Which would you drop or merge first? Is a W for one rare move (Fly) a good use of a gesture?
5. **A test.** If you had ten real people on phones for an hour, what would you measure to settle the doubtful points?
