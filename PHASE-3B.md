# Phase 3B — Artwork and track durations

## Complete — December 17, 2026

The user completed the seven manual test scenarios across two review builds. The final retest confirmed that a mixed-album folder shows its folder name and placeholder instead of the first album's title. The other scenarios were completed before that fix. The v0.2.0 version bump follows manual acceptance.

## Implementation decision

Keep IINA in charge of playback and live track changes. Separate reading metadata from opening files and from updating the player. This lets a future library use the same reader without adding a database, persistent cache or folder scan to the MVP.

| Approach | Coverage and cost | IINA access |
| --- | --- | --- |
| Existing playlist and mpv state | Fast and dependency-free. Provides the current tags and duration, with limited information about other tracks. No general cover image or duration cache API. | Current manifest |
| Local ffprobe and FFmpeg | Broad format support. Process startup per track, external installation, and a separate path for image bytes. Executed arguments can appear in IINA logs. | File-system permission for execution |
| Bundled JavaScript reader | Can read selected metadata ranges and skip audio. Self-contained, but each format needs compatibility and malformed-file testing. | File-system permission for ordinary local media paths |

IINA 1.5.2 uses an [internal cache in its sidebar](https://github.com/iina/iina/blob/v1.5.2/iina/SidebarPlaylistPane.swift#L802-L841). The [playlist interface](https://github.com/iina/iina/blob/v1.5.2/iina/JavascriptAPIPlaylist.swift#L32-L45) omits those cached values. See also [path handling](https://github.com/iina/iina/blob/v1.5.2/iina/JavascriptAPI.swift#L82-L134), [binary reads](https://github.com/iina/iina/blob/v1.5.2/iina/JavascriptAPIFile.swift#L127-L189) and [process execution](https://github.com/iina/iina/blob/v1.5.2/iina/JavascriptAPIUtils.swift#L89-L208).

## FLAC first

[The FLAC reader](plugin/metadata/flac.js) accepts a synchronous byte-range function and returns duration in seconds, normalized tags and an optional JPEG or PNG byte range. It follows [RFC 9639 section 8](https://www.rfc-editor.org/rfc/rfc9639.html#section-8). It prefers a front cover over a generic picture and skips external links. Set `artwork: false` to skip pictures. The reader limits comments to 1 MiB, covers to 8 MiB and metadata traversal to 256 blocks. Unsupported or malformed input can return null.

[Synthetic tests](tests/flac.test.js) run with `sh tests/run-tests.sh`. The separate review build connects the reader to playback. Local tests covered seven project FLAC copies through a read-only mock adapter. The user verified the installed plugin in IINA.

## Scope

The owner approved the broader IINA permission for separately installed snapshots only. The linked development manifest requests no permissions. The Codex sandbox and project-only development rules remain unchanged.

The [access module](plugin/metadata/access.js) resolves each entry again from the active player immediately before opening a read-only handle. It accepts absolute local-style FLAC paths, skips URLs and traversal components, and closes the handle after bounded reads. These are code-level restrictions. IINA's path API cannot independently enforce playlist membership or rule out a symbolic link or mounted network share. Use trusted local files. No FFmpeg, folder scans or persistent caches are used by the plugin.

## Review and installation

1. Review and commit the intended source changes yourself. The build uses the working files on disk, including any uncommitted edits.
2. From the project root, run `sh tests/run-tests.sh` and then `OPENSSL_CONF="$PWD/tests/openssl-test.cnf" TMPDIR="$PWD" node scripts/package.js`. Each build creates a fresh ignored folder under `dist/` with the archive and its exact unpacked contents for review.
3. Disable the linked **Custom Audio** plugin in IINA. Leave its link in place. Install the reviewed archive as **Custom Audio Review**, check the file-system permission prompt and enable only that copy.
4. Open one FLAC album, then a mixed-album playlist. Check the items below. Future working directory edits do not update the snapshot. To roll back, disable the review copy and re-enable the development copy.

## Acceptance checks for integration

- Render the current player immediately. A missing, invalid or unsupported entry must leave the existing fallback intact.
- Populate titles and durations before the user visits each row. Keep playback order and scroll position intact. Prefer live timing for the current item.
- Keep album artwork stable across tracks. Prefer the front cover. Fit the complete image in the rounded square. Use the folder for mixed albums, missing art and unsupported images.
- Keep binary images out of repeated playback updates. Fetch artwork once per collection and release it on replacement.
- Discard stale results after a playlist replacement or window close. Keep concurrent players independent and leave native video playback alone.
