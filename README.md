# Neon Getaway

A zero-build arcade getaway driver. One HTML page, Three.js from a CDN, and a handful of low-poly `.glb` models. It is meant to run on GitHub Pages and stay near 60 FPS on a school iPad.

## Play it on GitHub Pages

1. Push this folder to a GitHub repository. Keep `.nojekyll` at the repository root so Pages does not skip the `assets` folder.
2. In the repo, open Settings, then Pages. Set the source to Deploy from a branch, branch `main`, folder `/` (root).
3. Open the Pages URL. The game loads `js/game.js` as an ES module and the models from `assets/`. It needs a network connection the first time so the Three.js CDN can load. Later visits can use the browser cache.

Do not open `index.html` as a `file://` page. ES modules will not load that way.

## Play it on this computer

From this folder:

```
python -m http.server 8080
```

Then open `http://127.0.0.1:8080/`. Add `?selftest=1` to log a short drive check into the hidden boot log. Add `?debug=1` to draw the box colliders in green.

## Controls

Keyboard: WASD or arrows to drive, A and D to steer, Space or Shift for nitro, F to fire the roof turret, Q oil, R EMP, G repair, B bribe, E to talk or start a job or open the garage, M to mute, Esc or Help to pause and read stats.

On a tablet (coarse pointer or no hover), a steering stick sits on the left and gas, brake, nitro, and fire sit on the right.

## What is in the city

Eleven paved roads cross the map, with lane markings, intersections, four jump ramps, and neon block towers. The green pad at the origin is the safehouse. Twelve glowing rings start the jobs:

1. Central Bank Vault Smash
2. Armored Convoy Intercept
3. Diamond Store Smash-and-Grab
4. Cyber-ATM Hack & Haul
5. VIP Witness Escape
6. Art Museum Laser Heist
7. Casino Chip Hijack
8. Street Race Syndicate Takeover
9. Gold Bullion Train Depot Raid
10. Secret Tech Lab Blueprint Theft
11. Harbor Contraband Pickup
12. Rival Crew Turf Sabotage

Loot stays in the trunk until you lose the tail and roll onto the green pad. Wrecked cops, ramps, drifts, street props, and random cash trucks also pay into the trunk. A long drift climbs a 2x, 3x, then 5x multiplier and refills nitro. Mystery crates grant 2x Damage, Shield, or Infinite Nitro for 20 seconds.

Wanted level runs from 1 to 5 stars. Higher heat adds interceptors, roadblocks, spike strips, and SWAT vans. Hide at the safehouse, or fight with the turret, nitro rams, oil, and EMP.

The garage spends banked cash on speed, handling, armor, nitro, turret rate, turret damage, repair, EMP, and bribe. Paint, underglow, and the armored van are in the same shop. Cash and upgrades save in `localStorage` under `neon-getaway-save-v1`, including cops wrecked, heists finished, cash earned, and longest drift. Ranks run from Rookie Driver to City Kingpin.

## Models

Vehicles, kept as generated: `assets/player_car.glb`, `assets/police_car.glb`, `assets/heist_van.glb`.

Buildings and props: `assets/bank_building.glb`, `assets/safehouse.glb`, `assets/casino_museum.glb`, `assets/npc_fixer.glb`, `assets/cash_pallet.glb`. Each of those five is under 8,000 triangles. Roads, towers, ramps, lamps, hydrants, and cones are lightweight Three.js geometry so the iPad is not loading a whole city of unique meshes.

Sound is synthesized with the Web Audio API. There are no audio files.
