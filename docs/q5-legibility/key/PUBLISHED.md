# Published 2026-12-05, after phase 1 (preregistration §6.1)

The README above was written while the key was sealed; it is kept byte-for-byte. The key was published on xz's yes
("Yes, publish all") once every phase-1 receiver session (first run and the D4 re-run) had finished.

Verify: `sha256sum docs/q5-legibility/key/key-v3.canonical.json` must print
93d9b5696fe165fce091751b25285f87ebce3e9498e4835a751a771a56a0d045, the hash registered at commit ea37a38.
The check transcripts' hashes are in HASHES.txt.

Results: analysis/q5-legibility/phase1-combined/results.json (verdict), with the two runs it combines
(phase1/, phase1-rerun/), each with its sessions (every account, every fetch), grades and snapshot.
Phase 2 re-runs the same key after the public record is fixed, so it is not blind to the key's existence.
