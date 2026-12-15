We're developing an audio-focused plugin for the macOS media
player IINA.

Repository: https://github.com/iina/iina
Documentation: https://docs.iina.io/

First, create PROJECT.md and ROADMAP.md based on the following
decisions. Do not begin implementation yet.

## Project principles

- Extend audio playback only. Preserve normal video behavior.
- Standalone, resizable window with standard macOS furniture.
- HTML, CSS and JavaScript or TypeScript without frontend frameworks.
- Minimal dependencies and tooling.
- Working plugin code from the outset, no separate prototype.
- Automated testing throughout development.
- Local development and self-contained distribution.
- Ephemeral audio data. No library database or playback history yet.
- Keep discussions concise and avoid premature architecture.

## MVP

- Automatic activation when opening audio files, folders or
  playlists through Finder, Dock drops or IINA's Open menu.
- Two-column layout based on Affinity Designer references
  that I will provide.
- Reference artboard 1280 x 832, exported at 2x.
- Roboto Condensed, grayscale palette, tabular durations.
- Left column with artwork or placeholder, collection title
  and optional artist. Stable throughout collection playback.
- No album/folder/playlist classification required.
- Right column with current track title and artist.
- Previous, play/pause, next, seekable progress bar,
  elapsed and total time, mute and vertical volume popover.
- Scrollable track list with titles, durations and highlighted
  currently playing row.
- Only the track list scrolls.
- Additional window width primarily benefits the right column.
- Additional height reveals more tracks.
- Remember window geometry if supported.
- Installable IINA plugin package.

## Development phases

1. Verify native integration and automatic activation.
2. Implement the approved visual design.
3. Connect playback functionality and metadata.
4. Refine, test and package.

## Initial integration investigation

Previous source inspection of IINA v1.5.2 suggests using
iina.file-loaded, mpv track information, standaloneWindow
and core.window.miniaturized.

Verify against my installed IINA version.

A brief appearance of the native window is acceptable.
Minimizing the native window is an acceptable fallback.
Investigate cleaner supported alternatives first.

Test automatic Music Mode switching, pause-on-minimize,
embedded artwork detection, automatic track advancement,
opening additional audio, switching to video and window closing.

Also investigate whether opening new content from inside
the plugin can avoid redisplaying the native window, comparing
core.open() with manipulation of the existing playlist.

Do not change existing IINA preferences without discussing them.

## Post-MVP

- Repeat playlist
- Random playback preserving displayed track order
- Total playlist duration
- Cue forward/reverse
- Fullscreen experience
- Enhanced artwork and metadata handling
- Recent albums and playlists
- Local library management, including potential network drives

Post-MVP priorities will be determined by me.

## Outstanding design decisions

- Single versus double-click track activation
- Missing artwork placeholder
- Minimum window dimensions
- Fullscreen button inclusion
- Collection metadata fallback behavior

Start by preparing the two Markdown documents for review.
Keep them lean.