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

Keyboard: WASD or arrows to drive, A and D to steer, Space or Shift for nitro, click or the Fire button for the roof turret, F to exit or enter the car, Q oil, R EMP, G repair, B bribe, E to talk or start a job or open the garage, M to mute, Esc or Help to pause and read stats. On foot, 1 is the blaster, 2 is the SMG, and 3 is an EMP grenade. Click or Fire shoots.

On a tablet (coarse pointer or no hover), a steering stick sits on the left. Gas, brake, nitro, fire, and Exit/Enter Car sit on the right. Rob appears next to a mission ring.

## What is in the city

Eleven paved roads cross the map, with instanced asphalt tiles, intersections, four jump ramps, and instanced neon towers and shop blocks. The safehouse is a drive-in garage beside the origin. Twelve glowing rings start the jobs:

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

Loot stays in the trunk until you drive the car inside the garage. That shuts the bay door, clears wanted stars, banks the cash, and opens the upgrade shop. Wrecked cops, ramps, drifts, street props, and random cash trucks also pay into the trunk. A long drift climbs a 2x, 3x, then 5x multiplier and refills nitro. Mystery crates grant 2x Damage, Shield, or Infinite Nitro for 20 seconds.

Step out of the car with F (or Exit/Enter Car) to walk. The Central Bank has a real lobby: counters, a laser grid, a vault door, and cash bags. Shoot the vault, hit it with an EMP grenade, or press E up close, then walk over the bags and get back to the car. The other eleven rings still start and pay out with E or Rob.

Wanted level runs from 1 to 5 stars. Higher heat adds interceptors, roadblocks, spike strips, and SWAT vans. Police cars accelerate into rams that crack armor, throw sparks, and shake the camera. Low armor trails smoke. Hide inside the garage, or fight with the turret, nitro rams, oil, and EMP.

The garage spends banked cash on speed, handling, armor, nitro, turret rate, turret damage, repair, EMP, and bribe. Paint, underglow, and the armored van are in the same shop. Cash and upgrades save in `localStorage` under `neon-getaway-save-v1`, including cops wrecked, heists finished, cash earned, and longest drift. Ranks run from Rookie Driver to City Kingpin.

## Models

Vehicles, kept as generated: `assets/player_car.glb`, `assets/police_car.glb`, `assets/heist_van.glb`.

Buildings and props: `assets/bank_building.glb`, `assets/safehouse.glb`, `assets/casino_museum.glb`, `assets/npc_fixer.glb`, `assets/cash_pallet.glb`. The city grid uses `assets/road_straight.glb`, `assets/road_intersection.glb`, `assets/skyscraper_a.glb`, `assets/skyscraper_b.glb`, and `assets/shop_block.glb` as instances. `assets/bank_exterior.glb`, `assets/safehouse_garage.glb`, `assets/player_character.glb`, and `assets/street_props.glb` are the vault, the drive-in garage, the on-foot runner, and the sidewalk pack. Those modular models stay under 6,000 triangles with textures at 512. Ramps and breakable cones stay lightweight Three.js geometry.

Sound is synthesized with the Web Audio API. There are no audio files.
