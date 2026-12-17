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

### 3C. Proposed MP3 support

Evaluate MP3 tags, duration and embedded artwork. The approved runtime file access remains FLAC-only. Other formats continue to use the information supplied by IINA.

## Later discussion

Opening another album or folder in a new IINA window can leave both playing. Discuss whether starting the new collection should stop the previous audio player, how to handle intentionally independent windows and how to preserve native video behavior. No cross-window playback change is planned yet.

## 4. Refine, test and package

Run the automated suite and repeat the integration checks. Install the self-contained package locally and verify audio activation and normal video playback.

## After the MVP

The project owner will set priorities.

- In-player volume adjustment if needed
- Playlist repeat, random playback that preserves displayed order, total playlist duration and forward/reverse cueing
- Fullscreen experience and enhanced artwork and metadata handling
- Recent albums and playlists, plus local library management with possible network drive support
