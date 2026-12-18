# Architecture decisions

## ADR 001 — Let IINA own playback

**Status** — Accepted for v1.0.0.

**Context** — IINA can report embedded album artwork as a video track. Opening a custom player for every file with sound would interfere with movies.

**Decision** — On `iina.file-loaded`, [main.js](../plugin/main.js) requires audio and rejects any video track without the album-art flag. IINA and mpv own playlist order, playback and timing. The [view](../plugin/player.js) requests state every 250 ms while visible. It sends commands with the catalog revision so stale rows and gestures cannot control a replacement playlist.

**Consequences** — Each native player has an independent Audio window. Opening a second player can leave both playing. Switching to video or closing the native player ends the custom session. Dismissing Audio leaves playback running and stays in effect across tracks.

## ADR 002 — Bring Audio forward once and leave native controls available

**Status** — Accepted for IINA 1.5.2.

**Context** — The [window API](https://github.com/iina/iina/blob/v1.5.2/iina/JavascriptAPICore.swift#L216-L298) targets the main player. Minimizing it can pause playback and leaves the separate Music Mode player visible. The [standalone window API](https://github.com/iina/iina/blob/v1.5.2/iina/JavascriptAPIStandaloneWindow.swift#L11-L49) can set a frame but cannot read it back.

**Decision** — Reuse the resizable window. On activation or complete playlist replacement, request the foreground once on a visible check-in 250–1000 ms later. Keep the user's IINA preferences unchanged.

**Consequences** — A native window may appear briefly in front. Track changes do not repeatedly take focus. The plugin does not restore window geometry. In earlier tests with Music Mode off, adding and playing playlist entries kept the main window minimized while `core.open()` restored it. Revisit this if adding in-player browsing.

## ADR 003 — Read bounded metadata in packaged builds

**Status** — Accepted for local FLAC and MP3 playlist entries.

**Context** — Live tags describe the current track. The list needs durations and stable labels before every track has played. External tools would add dependencies and broader execution capabilities.

**Decision** — The [access module](../plugin/metadata/access.js) rechecks playlist identity and path before opening a read-only handle. It limits reads to 10 MiB per open within the first 64 MiB and closes the handle after use. The [FLAC](../plugin/metadata/flac.js) and [MP3](../plugin/metadata/mp3.js) readers accept byte ranges independently of IINA. They return tags, duration and an optional JPEG or PNG range. Scan up to four entries per batch and retrieve shared artwork separately.

**Consequences** — Durations fill progressively. Live timing takes precedence over estimates. Unsupported or malformed entries fall back to IINA data or filenames. The player caches data in memory, discards stale entries and sends artwork only when its version changes. No folder scans, media writes, persistent library, external programs or network requests. Paths can still resolve through symlinks or mounted shares.

## ADR 004 — Separate installed packages from linked development

**Status** — Accepted for v1.0.0.

**Context** — A linked plugin reflects edits immediately. IINA's file-system permission covers more than the metadata reader needs.

**Decision** — Keep the [development manifest](../plugin/Info.json) permission-free. The [packager](../scripts/package.js) creates independent snapshots from an explicit file list, bundles the readers and includes the license and notice. The release uses `io.github.caltemose.iina-easy-listening`. Review and development append `.review` and `.dev` respectively.

**Consequences** — Only installed snapshots request file access. Rebuild to include edits. Enable one variant at a time. The repository link identifies the source without configuring an update feed.

## Regression checks

Run the [automated suite](../README.md#build-and-test) first. The mocks exercise logic and messaging. Check native behavior separately in IINA.

1. Open a FLAC with artwork from Finder. Check the cover and close the native player. Audio should close too.
2. Drop an MP3 folder on the Dock icon. Check pause, seeking, mute, track advancement and window focus.
3. Open a named playlist via File → Open. Close Audio and confirm playback advances without reopening it.
4. Let the final track end naturally. Check for stale playback or unexpected reopening.
5. Open video directly. Only the native player should appear.
6. Advance from audio to video in a mixed playlist. Audio should close while video plays.

For optional silent fixtures, run `sh tests/make-fixtures.sh`. The script prints a new project-local directory. The `--with-video` option requires FFmpeg for fixture creation only.
