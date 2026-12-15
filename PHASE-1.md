# Phase 1 verification

Tested with `/Applications/IINA 2.app` 1.5.2 (184), mpv 0.41.0. The other installed copy, `IINA.app` 1.5.0 (180), shares the plugin directory and preferences. The development link points to [plugin](plugin). Run `sh tests/run-tests.sh` from the project root. It runs `node --test` with project-local temporary storage and an empty OpenSSL configuration scoped to the offline test process. The tests simulate IINA events.

## Observed behavior

- On a clean launch, macOS Launch Services requests for a FLAC, an audio folder and an M3U each created a separate native player and plugin window. The plugin windows initially overlap. A separate MP4 created only a native video window.
- A mixed M3U advanced from plain MP3 to MP3 with embedded artwork to MP4 with sound. The same standalone window stayed open across audio tracks, then closed as IINA returned to video.
- At `iina.file-loaded`, mpv reported the cover as video with `albumart: true`. The MP4 reported `albumart: false`. Activation requires an audio track and no non-artwork video.
- Closing the standalone window leaves playback running. The plugin respects dismissal across tracks until video loads or the native player closes.

## Native window

| Launch settings | Result of setting `core.window.miniaturized` |
| --- | --- |
| Automatic Music Mode on | Main window reports minimized. The separate Music Mode player remains visible. |
| Music Mode off, pause-on-minimize off | Main window minimizes and playback continues. |
| Music Mode off, pause-on-minimize on | Main window minimizes and playback pauses. |

With Music Mode off, `playlist.add()` followed by `playlist.play()` kept the main window minimized. Opening another FLAC with `core.open()` restored it. Prefer playlist operations for in-player additions.

The [window API](https://github.com/iina/iina/blob/v1.5.2/iina/JavascriptAPICore.swift) exposes visibility for reading and minimization for the main window. It exposes no supported way to hide the Music Mode player. Leave the native controls available during development. A single visible window would require revisiting Music Mode and pause-on-minimize with the user.

The [standalone window](https://github.com/iina/iina/blob/v1.5.2/iina/PluginStandaloneWindow.swift) is titled, closable and resizable. Its style omits native minimization. The [plugin API](https://github.com/iina/iina/blob/v1.5.2/iina/JavascriptAPIStandaloneWindow.swift) can set its frame but provides no frame getter for restoring geometry.

## Source verification

In 1.5.2, [external opens](https://github.com/iina/iina/blob/v1.5.2/iina/AppDelegate.swift#L736-L765) and [File → Open](https://github.com/iina/iina/blob/v1.5.2/iina/AppDelegate.swift#L915-L934) both call `PlayerCore.openURLs`. The [main player](https://github.com/iina/iina/blob/v1.5.2/iina/MainWindowController.swift#L1424-L1446) and [Music Mode player](https://github.com/iina/iina/blob/v1.5.2/iina/MiniPlayerWindowController.swift#L411-L419) both emit the close event handled by the plugin.

## Phase 1 complete — manual audio checks passed

On December 14, 2026, the user confirmed all three checks below with the WAV fixtures. The standalone Audio window is the plugin window. Closing it left playback running across the track change, while closing the native IINA player also closed the plugin window.

### Steps to repeat the checks

Start IINA 2 normally with Custom Audio enabled and no media open. The earlier Finder attempt replayed the launch playlist, so check the selected filename in IINA each time. These fixtures are silent. Watch the playback timer.

1. In Finder, use **Open With → IINA 2** on Long.wav (or Long.flac). Confirm the Audio window appears. Close the native player while Audio is visible. Both windows should close.
2. Drag Collection onto the IINA 2 Dock icon. Confirm both tracks load and the same Audio window stays open across the track change. Close the native player.
3. Use **File → Open** for Music.m3u. Confirm all three tracks load and Audio opens again. Close only Audio during the first track. Playback should continue through the next track without reopening Audio.

## Generating fixtures

Run `sh tests/make-fixtures.sh` to create a fresh directory under `tests/fixtures.*`. The script prints its path. With FFmpeg it generates plain and illustrated MP3s plus a FLAC. Otherwise Node generates three WAV files without artwork. Both sets include Collection and Music.m3u. The generated directory can be discarded after testing.

Reserve `sh tests/make-fixtures.sh --with-video` for a future native video regression check. It requires FFmpeg and adds Video.mp4 and Mixed.m3u.
