# Smart Enemies: Nemesis

A companion mod, versioned here and shipped as a release asset (`nemesis-<version>.lsmod`). Work on it in
`ai-mod/nemesis` (which has its own `types/`) and copy src/, test/ and mod.toml here before a release.

- 0.6.0: three nemeses with their own levels (Rhasgar the Scaled, a Lizalfos; Gorrak the Club, a club Moblin;
  Vessa the Blade, a Gerudo thief, in the Gerudo lands only). "Every new place" (on by default): one comes on each
  map change, not a reload of the same map, at most once every 90 s, never in a boss room, skipping a kind whose base
  enemy the map already has. A 0.5 save's Rhasgar keeps his level. In Squadala co-op, run it in one game only.
- 0.5.1: tells Smart Enemies Rhasgar's level (his items' fire burst grows with it).
