# Easy Listening for IINA

Easy Listening is a dedicated audio player for [IINA](https://iina.io/) with larger text, generous spacing and easy-to-use playback controls. Browse the track list alongside the album cover, tap a track to play it, or drag to scroll. IINA handles playback and keeps its normal video interface.

## Installation

Tested on macOS with IINA 1.5.2. The plugin uses installed fonts, preferring Roboto Condensed when available.

1. [Build the package](#build-and-test) if you don't already have `EasyListening-1.0.0.iinaplgz`.
2. Open the archive with IINA and review the [file-system permission](#media-access).
3. Enable **Easy Listening** in IINA's plugin settings. Keep only one copy enabled.

**Upgrading from Custom Audio?** Disable any earlier Custom Audio variants and linked development copies first. Easy Listening has a new identifier, so IINA installs it separately.

## Playback

Open an audio file, folder or playlist from Finder, the Dock or IINA's File menu. The current track stays highlighted when paused. The collection panel stays in place while the track list scrolls.

| Action | Control |
| --- | --- |
| Play a track | Click or tap its row |
| Seek | Tap or drag along the progress bar |
| Restart or go back | Previous restarts after three seconds and goes back near the start |
| Mute or restore sound | Tap the speaker. Adjust volume with your usual controls |
| Keep listening without Audio | Close the custom window |
| End the session | Close the native IINA player |

The native window may appear briefly in front. Opening another IINA player can start a second independent session. The expansion arrows are inactive in v1.0.0.

## Media access

The packaged plugin requests IINA's file-system permission to read tags, durations and embedded JPEG or PNG covers from FLAC and MP3 files in the current playlist. IINA grants broader access than the plugin uses. The reader opens files read-only and limits each open to 10 MiB of reads within the first 64 MiB. Use trusted local media because paths can lead through symlinks or mounted shares.

Durations fill in gradually on large playlists. Other formats rely on IINA's metadata and filenames. The plugin keeps metadata in memory for the session. It does not scan directories, write media, run external programs or make network requests.

## Build and test

From the repository root on macOS with Node.js and the system zip utility, run

```sh
sh tests/run-tests.sh
OPENSSL_CONF="$PWD/tests/openssl-test.cnf" TMPDIR="$PWD" node scripts/package.js release
```

The build prints the archive path under `dist/`. It packages the current working files without installing anything. Omit `release` to build **Easy Listening Review**. The linked **Easy Listening Dev** copy requests no permissions and relies on IINA for metadata.

See the [design specification](docs/design.md), [architecture decisions and integration checks](docs/architecture.md) and [roadmap](ROADMAP.md).

## License

Copyright © 2026 Chad Altemose

The source code, scripts, tests, documentation and original SVG icons are licensed under the [GNU General Public License, version 3 only](LICENSE) (`GPL-3.0-only`).

Chad Altemose drew the nine icons in Affinity Designer. The plugin bundles no fonts or album artwork.
