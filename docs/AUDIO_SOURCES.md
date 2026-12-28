# Dong Boys Racing — CC0 Audio Sources & Event Mapping

All bundled starter music and SFX in [`assets/audio/`](../assets/audio/) (~7.2 MB total) are **CC0 (Public Domain)** and verified directly from OpenGameArt.org.

## 1. Bundled Files → Game Event Mapping

### Music (`assets/audio/music/`)

| File | Original Source | Recommended Use |
|---|---|---|
| `lobby_title.mp3` | [5 Chiptunes (Action)](https://opengameart.org/content/5-chiptunes-action) — Juhani Junkala (CC0) | Lobby & car/tuning picker loop |
| `race_theme_1.mp3` | [5 Chiptunes (Action)](https://opengameart.org/content/5-chiptunes-action) — Juhani Junkala (CC0) | Race music (laps 1–2 / default loop) |
| `race_theme_2.mp3` | [5 Chiptunes (Action)](https://opengameart.org/content/5-chiptunes-action) — Juhani Junkala (CC0) | Final lap / high-energy race variant |
| `podium_finish.mp3` | [5 Chiptunes (Action)](https://opengameart.org/content/5-chiptunes-action) — Juhani Junkala (CC0) | Finish line & race leaderboard loop |

### Engine & Arcade SFX (`assets/audio/sfx/`)

| Game Event | Bundled File(s) | Notes |
|---|---|---|
| Engine idle / cruise | `engine_idle.wav` ([source](https://opengameart.org/content/racing-car-engine-sound-loops), CC0) | Loop and crossfade with `engine_rev.wav` |
| Engine throttle / RPM | `engine_rev.wav` ([source](https://opengameart.org/content/racing-car-engine-sound-loops), CC0) | Modulate `playbackRate` (`0.75`–`1.85`) with car speed |
| Item box pickup | `sfx_100_cc0/sfx100v2_items_01.ogg`, `sfx100v2_items_02.ogg` | Crisp arcade chime |
| Car / fence / boulder bump | `sfx_100_cc0/sfx100v2_hit_01.ogg`–`03.ogg`, `sfx100v2_wood_hit_01.ogg`–`03.ogg` | Use wood hits on timber fences/boardwalk |
| Metal / shield block | `sfx_100_cc0/sfx100v2_metal_hit_01.ogg`–`02.ogg`, `sfx100v2_metal_01.ogg` | Shield deflection & bumper clanks |
| Glass / shrink / shield shatter | `sfx_100_cc0/sfx100v2_glass_01.ogg`–`03.ogg` | High-feedback pop |
| Whoosh / boost / bottle rocket | `sfx_100_cc0/sfx100v2_air_01.ogg`–`03.ogg` | Layer under boost/throw |
| UI toggle / ready-up click | `sfx_100_cc0/sfx100v2_switch_01.ogg`, `sfx100v2_switch_02.ogg` | Lobby car & tuning preset selection |
| Water splash / OOB | `sfx_100_cc0/sfx100v2_loop_water_01.ogg`–`03.ogg` | Lake splash & sprinkler trap |
| Thunder / Swooping Magpie strike | `sfx_100_cc0/sfx100v2_thunder_01.ogg` | Dramatic chaos/leader-hit sting |
| Park ambience (optional subtle bed) | `sfx_100_cc0/sfx100v2_loop_ambient_01.ogg`–`02.ogg` | Very low gain (`0.08`) in lobby |

All `sfx_100_cc0/*` files come from [100 CC0 SFX #2](https://opengameart.org/content/100-cc0-sfx-2) by rubberduck (CC0).

## 2. Procedural WebAudio Layer (Recommended for `agent-gameplay`)

Pair the bundled files with tiny zero-asset WebAudio synthesizers so every arcade action feels tactile without inflating download size:
- **Countdown beeps (3-2-1-GO):** short square/triangle oscillator tones (`440 Hz` × 3, `880 Hz` on GO).
- **Tire drift screech:** bandpass-filtered white noise gated while drifting, pitch-shifted with slip angle.
- **RC electric motor whine (optional subtle layer):** gentle high-pitched sine/triangle tracking speed so the cars subtly *feel* RC-powered!
- **Item roulette tick:** rapid soft blip decaying as the power-up slot locks in.

## 3. Optional Extra Verified CC0 Libraries (If You Want More Variety Later)

Every link below was verified HTTP 200 and CC0:
- [Kenney — Impact Sounds](https://kenney.nl/assets/impact-sounds) (130 hits, thuds, crashes)
- [Kenney — Interface Sounds](https://kenney.nl/assets/interface-sounds) (100 crisp UI sounds)
- [Kenney — Digital Audio](https://kenney.nl/assets/digital-audio) (60 retro synth beeps & power-up stings)
- [Kenney — Music Jingles](https://kenney.nl/assets/music-jingles) (short victory / countdown stings)
- [3D Valley — Free CC0 Game Music](https://3dvalley.com/music) (extra upbeat chiptune loops)
