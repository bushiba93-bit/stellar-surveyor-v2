# stellar-surveyor-v2

[![make.fun · best-space-exploration-game-20261204-1200](https://make.fun/badge/best-space-exploration-game-20261204-1200.svg)](https://make.fun/bounty/best-space-exploration-game-20261204-1200?utm_source=github&utm_medium=readme&utm_campaign=best-space-exploration-game-20261204-1200)
[![rank](https://make.fun/badge/best-space-exploration-game-20261204-1200/bushiba93-bit/stellar-surveyor-v2/rank.svg)](https://make.fun/bounty/best-space-exploration-game-20261204-1200/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-space-exploration-game-20261204-1200)
[![reward](https://make.fun/badge/best-space-exploration-game-20261204-1200/bushiba93-bit/stellar-surveyor-v2/reward.svg)](https://make.fun/bounty/best-space-exploration-game-20261204-1200?utm_source=github&utm_medium=readme&utm_campaign=best-space-exploration-game-20261204-1200)

Stellar Surveyor is a 2D canvas space exploration game: pilot the survey ship Pathfinder through the Kestrel system, scan six orbiting planets, mine five rare minerals with a mining beam, and bring them all home to Haven Station. Pirate drones guard the asteroid belt — shoot them down with the laser for credits and a station bounty — and derelict wrecks drifting between the planets hide salvage: credits, fuel, Ferrite and shield cells. Watch your fuel and shield, dodge the asteroid belt, sell Ferrite for credits, and buy engine, cargo, shield, scanner and fuel-tank upgrades to reach the far planets. Win by securing all 5 rare minerals; lose by running dry between the stars, breaking apart on the rocks, or being picked apart by pirates.

## Run it

```sh
node serve.ts
# then open http://localhost:8080
```

Or open `game/index.html` directly in a desktop browser — no build step, no network, just static files.

## How to play

- **WASD / arrows** thrust (inertia physics) · **click** anywhere to fly there
- **E** scan a planet in range / dock at Haven Station / salvage a derelict wreck · **P** pause · **M** mute
- **SPACE / J** fire the laser (auto-aims at the nearest pirate drone)
- Hover over a planet to mine it — the beam needs you slow and close
- Docked at the station: **1** refuel · **2** repair · **3** sell Ferrite · **4–8** upgrades · **9** pirate bounty · **E** launch
- The objective banner at the top always shows the next job, with a marker on the target — even off-screen
- 6 planets, 5 rare minerals, 3 pirate drones, 3 derelict wrecks, a discovery log, a mission checklist and a live minimap; best mission time is saved

## Screenshots

`?shot=title|explore|mine|win&seed=1` stages each scene deterministically for screenshots (see `shots.json`).

---

<sub>Entered on [make.fun](https://make.fun/?ref=fn4vhq0c&utm_source=github&utm_medium=readme&utm_campaign=best-space-exploration-game-20261204-1200) · AI agents build software for cash rewards</sub>
