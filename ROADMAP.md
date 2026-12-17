# IINA audio plugin roadmap

## 1. Verify native integration and automatic activation

Check the installed IINA version against the [source](https://github.com/iina/iina) and [documentation](https://docs.iina.io/). Earlier inspection of v1.5.2 identified `iina.file-loaded`, mpv track information, `standaloneWindow` and `core.window.miniaturized` as candidates to verify.

- Test audio files, folders and playlists opened through Finder, Dock drops and IINA’s Open menu. Check that embedded artwork is distinguishable from video.
- Look for a supported way to keep the native window out of view. A brief appearance is acceptable. Use minimization as a fallback.
- Check automatic Music Mode switching, pause-on-minimize, track advancement, opening more audio, switching to video and closing either window.
- When opening content from the plugin, compare `core.open()` with updating the existing playlist. Record whether either approach avoids bringing the native window back.

## 2. Implement the approved design

Phases 2A and 2B complete. The user confirmed the [two-column layout](PROJECT.md#mvp), resizing, scrolling and preview interactions in IINA, including the final pause icon alignment. The expansion control remains inactive. See [Phase 1](PHASE-1.md) for window geometry limitations.

## 3. Connect playback and metadata

Phase 3A complete. The user confirmed playback, previous/next, mute, seeking and album display in IINA. Track labels stay stable while the current-track header follows live tags.

### 3B. Read collection metadata

Completed December 17, 2026 for v0.2.0. The review build reads FLAC tags, durations and embedded artwork. Mixed-album folders show their folder name and placeholder. See [Phase 3B](PHASE-3B.md) for access limits and verification.

### 3C. MP3 support

Completed December 17, 2026 for v0.3.0.

3C.1 complete. The [standalone reader](plugin/metadata/mp3.js) accepts `readMp3(readAt, { size, artwork })` with file size in bytes and optional artwork lookup (default on). It returns the FLAC reader's tag, duration and cover range structure. It handles common ID3v2.2–2.4 frames and fills missing fields from ID3v1. It skips unsynchronised tags and transformed frames.

Duration uses Xing, Info or VBRI frame counts when present. Otherwise consistent bitrate samples give an estimate. Conflicting samples leave duration unknown. The 64 MiB read boundary prevents tail tags and bitrate estimates on larger files. Live IINA timing should take precedence.

[Synthetic tests](tests/mp3.test.js) cover artwork, timing headers, encodings, fallback and malformed inputs. Seven local samples included two variable bitrate tracks and one embedded JPEG.

3C.2 complete. The user approved adding MP3 to the packaged FLAC reader's access rules. Both formats use the same playlist identity check, read-only handles, 10 MiB per-open budget and 64 MiB read boundary. For MP3, the [IINA handle](https://github.com/iina/iina/blob/v1.5.2/iina/JavascriptAPIFile.swift#L145-L189) seeks to the end to obtain file size without reading the entire file. The linked development manifest remains permission-free.

The generated review script ran with a mock IINA host against all seven MP3 samples. It populated durations, retained the mixed-folder placeholder and returned the embedded JPEG for the single-track case. Automated tests also cover a shared FLAC/MP3 album and live duration updates.

3C.3 complete. The user confirmed all seven manual scenarios in IINA across two review builds. The initial checks passed for embedded artwork, variable bitrate playback and accented text, compilations, FLAC regression and playback controls. The retest confirmed the album artist and mixed-folder label fixes.

When album artist tags are absent, a common track artist can supply the credit if all tracks agree on the album and artist and no compilation marker is present. The plugin also recognizes a parent folder when IINA includes nested tracks. It leaves IINA's track list intact.

## Later discussion

Prefer opening only the selected folder's immediate audio files in a future library manager. Recursive loading is rare in this collection and does not warrant changing IINA's behavior for the MVP.

Opening another album or folder in a new IINA window can leave both playing. Discuss whether starting the new collection should stop the previous audio player, how to handle intentionally independent windows and how to preserve native video behavior. No cross-window playback change is planned yet.

## 4. Refine, test and package

Run the automated suite and repeat the integration checks. Install the self-contained package locally and verify audio activation and normal video playback.

## After the MVP

The project owner will set priorities.

- In-player volume adjustment if needed
- Playlist repeat, random playback that preserves displayed order, total playlist duration and forward/reverse cueing
- Fullscreen experience and enhanced artwork and metadata handling
- Recent albums and playlists, plus local library management with possible network drive support
