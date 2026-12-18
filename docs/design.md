# Easy Listening design

Give audio playback a dedicated, resizable window with standard macOS controls. Preserve IINA’s normal video behavior.

## Layout

Activate automatically when someone opens audio files, folders or playlists through Finder, a Dock drop or IINA’s Open menu.

The reference layout uses a 1280 × 832 Affinity Designer artboard exported at 2×. The gray area fills the content below the native title bar. Use Roboto Condensed, a grayscale palette and tabular figures for durations.

- **Left column** — Keep the artwork, collection title and optional artist stable across tracks. Fit the complete cover inside a rounded square, preserving its proportions. Use the two-tone folder for missing artwork and mixed-album collections. Inset the metadata slightly and truncate the collection title after three lines.
- **Right column** — Align the control bar and track list edges. Keep the current title and artist on separate single lines with ellipses. Show previous, play/pause, next, elapsed time, a seek bar, total time and a speaker button that toggles mute. Omit the volume slider shown in the alternate reference.
- **Track list** — Use uniform 4 px gaps. Reserve space for the current-track triangle on every row. Keep the dark highlight and triangle while paused. Truncate titles to one line and keep right-aligned durations visible. Only the list scrolls. Reserve a stable gutter and show the scrollbar whenever the list overflows.
- **Resizing** — Give most extra width to the right column. Use extra height to show more tracks. Remember window size and position if supported.

## Visual specifications

Use Roboto Condensed Regular (400) throughout. At the reference size, convert Affinity points to CSS pixels using 300 DPI × points ÷ 72. The 2× export doubles raster resolution only.

| Text | Affinity | CSS size | Color |
| --- | ---: | ---: | --- |
| Current track title | 10 pt | 41.67 px | `#000000` |
| Current track artist | 9 pt | 37.5 px | `#484848` |
| Collection title | 6 pt | 25 px | `#000000` |
| Collection artist | 6 pt | 25 px | `#484848` |
| Track titles and durations | 8 pt | 33.33 px | `#616161` |
| Highlighted title, duration and triangle | 8 pt (text) | 33.33 px (text) | `#EDEDED` |
| Elapsed and total time | 6 pt | 25 px | `#5C5C5C` |

- Window background `#B4B4B4`, control bar `#E5E5E5`, scrollbar `#969696`.
- Track rows `#EDEDED`, highlighted row `#616161`.
- Artwork placeholder and unplayed progress `#A1A1A1`. Folder foreground `#616161`, back `#3B3B3B`.
- Use `speaker.svg` for sound on and `mute.svg` for muted. Keep both in the same 29 × 22 box so the speaker stays fixed when the waves disappear.

## Touch and playback

- Skip hover states. Shrink the previous, play/pause and next graphics slightly while pressed. Keep touch targets fixed and center play and pause optically.
- Tap or drag to seek. Keep the handle appearance unchanged while pressed. Synchronize both times, progress and track duration during live playback.
- Previous restarts the current track after about three seconds of playback. Near the start it goes to the preceding track.
- A single tap plays a row. Dragging scrolls without activating a row. Bring a newly playing track into view when needed and allow free scrolling between track changes.

## Collection labels

| Collection | Title | Artist |
| --- | --- | --- |
| Named playlist | Playlist name | Blank |
| Shared album | Album title | Consistent album artist, or a common track artist if album artist is absent |
| Compilation | Album title if available, otherwise folder name | Blank |
| Mixed albums | Folder name | Blank |
| Missing album tags | Folder name, retaining the existing “Artist - Album” naming convention | Only a reliable credit |
| Individual untagged file | Filename without extension | Blank |
| No usable collection information | Playlist | Blank |

Keep the existing proportional scaling below 960 × 540 content pixels. No new minimum size is needed. Keep the disabled diagonal arrows visible as a reminder to revisit expansion after the MVP.

See the [architecture decisions](architecture.md) and [roadmap](../ROADMAP.md).
