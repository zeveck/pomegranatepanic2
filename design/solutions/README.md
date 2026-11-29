# Proof the game can be finished

Pomegranate Panic 2 is one endless run (seeded), so "levels" are proved with
seeded autopilot runs. The autopilot (`game/js/autopilot.js`) only acts
through `tryPlace()`, the same call a click uses, so it obeys the cooldown.

Serve `game/` on 127.0.0.1:8123, open it with playwright-cli as session
`desktop`, press Enter once (unlocks audio), then:

- **Boss** (`boss-regression.sh SEED [seconds]`): new run with SEED, jump to
  the Hades fight via `__game.startBoss()`, autopilot for 150 s.
  Result 2026-10-29 (seeds 1–12): 6 wins; 5 still alive and fighting at
  150 s; 1 loss (seed 12, stage 5, after using the blessing). Every
  "away" gap at every stage was survived in every run except that one.
- **Full runs** (from the title, no shortcuts):
  `G.newRun(seed); for (...) G.fastForward(5)` for 300 s.
  Result (seeds 11–20, before seed timing was tightened): reached Hades in
  6/10 (between 200 s and 300 s, the autopilot doesn't steer to seeds) and
  won every boss fight it reached; never died in the descent.
- **Re-run 2026-11-13** (adding "Report a bug"): boss seeds 1–12: 10 wins,
  2 losses (7, 11). Full runs seeds 11–20 for 300 s: 9 reached Hades, none
  died in the descent; results identical to the code before the change.
- **Re-run 2026-11-29** (issue #1, Hades couldn't be hit after a real
  descent: his hit area was in screen coordinates, the pom's in world ones;
  the early-start boss check above hid it, because the camera had barely
  moved at 3 s). Fixed by giving Hades world coordinates like everything
  else and shifting them only to draw him. Full runs from the title, seeds
  11–20, 300 s: before, 0 hits on Hades in all 10; after, 3 wins and hits in
  8 of 10. Boss started 20/40/60 s into a run: before, no hits; after, wins
  on seeds 14, 22, 23, 25. Boss seeds 1–12 (started at 3 s): 8 wins, 2
  losses, 2 still fighting at 150 s. A boss check must start after a real
  descent, not 3 s in.
- **Touch**: phone session (iPhone 15) taps place ramps at the finger
  (`.gamegen` play-test log), keyboard initials entry saves to localStorage.
