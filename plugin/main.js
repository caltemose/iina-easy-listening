const { event, mpv, core, playlist, standaloneWindow: audioWindow } = iina

function isAudio(tracks) {
  return Array.isArray(tracks) &&
    tracks.some(track => track.type === "audio") &&
    !tracks.some(track => track.type === "video" && !track.albumart)
}

let active = false
let foregroundSince = null
let initialized = false
let revision = 0
let catalog = null
let lastScan = 0
const known = new Map()
let collectionInfo = null
// Only the reviewed package defines this reader. The linked copy stays inert.
const readEntry = typeof readPlaylistMetadata === "function" ? readPlaylistMetadata : null
let pending = false
let artwork = ""
let artVersion = 0

function setArtwork(image) {
  if (image !== artwork) {
    artwork = image
    artVersion++
  }
}

function deactivate() {
  foregroundSince = null
  if (active && audioWindow.isOpen()) audioWindow.close()
  active = false
  catalog = null
  known.clear()
  collectionInfo = null
  pending = false
  setArtwork("")
}

// Use only the names and tags already supplied by the current player.
function basename(path) {
  return (path || "").split("/").pop().replace(/\.[^.]+$/, "")
}

function albumArtist(tags) {
  return tags.album_artist || tags.albumartist || tags["album artist"] || ""
}

function compilation(tags, artist) {
  return /^(1|true|yes)$/i.test(tags.compilation || tags.tcmp || "") ||
    /^(various(?: artists)?|v\.?\s*\/?\s*a\.?)$/i.test(artist)
}

function collectionFor(entries, tags, ids) {
  const first = entries[0]
  const source = (first["playlist-path"] || "").replace(/\/$/, "")
  const directory = item => (item.filename || "").split("/").slice(0, -1).join("/")
  const folders = entries.map(directory)
  const folder = folders.reduce((a, b) => a.length <= b.length ? a : b)
  const shared = folders.every(path => path === folder)
  // A recursive open can list a child first. Only infer a root if it
  // contains a track itself, or IINA supplied it as the source directory.
  const under = root => root.startsWith("/") &&
    folders.every(path => path === root || path.startsWith(root + "/"))
  if (source && !folders.includes(source)) {
    return { title: under(source) ? source.split("/").pop() : basename(source), artist: "" }
  }
  const name = folder.split("/").pop() || "Playlist"
  if (!shared && entries.length > 1) {
    return { title: under(folder) ? name : "Playlist", artist: "" }
  }
  const artist = albumArtist(tags)
  if (entries.length === 1) {
    const stored = known.get(ids[0]).tags
    const credit = stored && albumArtist(stored) || artist || tags.artist || stored?.artist || ""
    return {
      title: stored?.album || tags.album || tags.title || basename(first.filename),
      artist: compilation(tags, artist) || compilation(stored || {}, credit) ? "" : credit
    }
  }

  // Keep the folder label while scanning, or when known album tags disagree.
  // Missing tags alone don't establish that this is a mixed collection.
  const albums = new Set(ids.map(id => {
    const info = known.get(id)
    return (info.tags?.album || info.liveAlbum || "").trim().toLowerCase()
  }).filter(Boolean))
  if (pending || albums.size > 1) return { title: name, artist: "" }

  const fields = ids.map(id => known.get(id).tags)
  const album = fields[0]?.album
  const commonAlbum = album && fields.every(row => row?.album === album)
  const untaggedAlbum = !albums.size && fields.every(row => row && !row.album)
  if (commonAlbum || untaggedAlbum) {
    const hasAlbumArtist = fields.some(row => albumArtist(row))
    const creditFor = row => hasAlbumArtist ? albumArtist(row) : row.artist || ""
    const credit = creditFor(fields[0]).trim()
    const consistent = credit && !compilation(tags, artist) && fields.every(row =>
      !compilation(row, credit) && creditFor(row).trim().toLowerCase() === credit.toLowerCase())
    if (commonAlbum || !name.includes(" - ")) {
      return { title: album || name, artist: consistent ? credit : "" }
    }
  }

  const firstKey = ids[0]
  // A track performer alone is never evidence of a multi-track album credit.
  if (collectionInfo && collectionInfo.first === firstKey) {
    if (compilation(tags, artist) ||
        (artist && artist.toLowerCase() !== collectionInfo.artist.toLowerCase())) {
      collectionInfo.artist = ""
    }
    return collectionInfo
  }
  let title = tags.album || name
  let credit = artist
  const split = name.indexOf(" - ")
  if (artist && name.toLowerCase().startsWith(artist.toLowerCase() + " - ")) {
    title = tags.album || name.slice(artist.length + 3)
  } else if (split > 0 && (!tags.album || name.endsWith(" - " + tags.album))) {
    title = tags.album || name.slice(split + 3)
    credit = name.slice(0, name.length - title.length - 3)
  }
  if (compilation(tags, artist) || compilation(tags, credit)) credit = ""
  collectionInfo = { first: firstKey, title, artist: credit }
  return collectionInfo
}

// Treat plain leading numbers as track numbers only when supported by a
// sequence. Avoid stripping title words such as "99" in "99 Red Balloons".
function trackPrefix(name) {
  return /^(\d{1,3})(?:[.)_-]|\s+-)?\s+(?=\S)/.exec(name)
}

function displayTitle(item, collection, numbered) {
  const raw = item.title || basename(item.filename)
  const folder = (item.filename || "").split("/").slice(-2, -1)[0]
  const prefix = [collection.artist, collection.title].filter(Boolean).join(" - ")
  for (const label of [folder, prefix]) {
    if (label && raw.toLowerCase().startsWith(label.toLowerCase() + " - ")) {
      return raw.slice(label.length + 3).replace(/^\d{1,3}(?:[.)_-]|\s+-)?\s+(?=\S)/, "")
    }
  }
  // Preserve ordinary titles containing numbers or hyphens.
  const match = trackPrefix(raw)
  if (match && numbered) return raw.slice(match[0].length)
  return raw.replace(/^.+? - .+? - \d{1,3}(?:[.)_-]|\s+-)?\s+(?=\S)/, "")
}

function playlistKeys(entries) {
  return entries.map(item => JSON.stringify([item.id, item.filename]))
}

function sameKeys(left, right) {
  return left.length === right.length && left.every((id, index) => id === right[index])
}

// Yield between small batches using the existing window heartbeat. No file
// handles survive a call, and no work is scheduled by webview-supplied paths.
function enrich(entries, ids) {
  let remaining = 4
  pending = false
  for (let index = 0; index < entries.length; index++) {
    const item = entries[index]
    const key = ids[index]
    const info = known.get(key)
    if (info.checked || !/\.(flac|mp3)$/i.test(item.filename)) continue
    if (remaining === 0) {
      pending = true
      break
    }
    remaining--
    const result = readEntry(index, key, false)
    info.checked = true
    if (!result) continue
    info.tags = result.tags
    info.hasCover = result.hasCover
    if (!info.duration) info.duration = result.duration
  }
  const records = ids.map(id => known.get(id))
  const first = records[0].tags
  const commonAlbum = first && (records.length === 1 ||
    (first.album && records.every(row => row.tags?.album === first.album)))
  if (!pending && commonAlbum && !artwork) {
    const index = records.findIndex(row => row.hasCover && !row.coverFailed)
    if (index >= 0) {
      const image = readEntry(index, ids[index], true)?.image
      if (image) setArtwork(image)
      else {
        records[index].coverFailed = true
        pending = records.some(row => row.hasCover && !row.coverFailed)
      }
    }
  }
}

function scan(loadMetadata = false) {
  const entries = mpv.getNative("playlist")
  if (!Array.isArray(entries) || !entries.length) return false
  const current = mpv.getNumber("playlist-pos")
  const entry = entries[current]
  if (!entry) return false

  const tags = {}
  const metadata = mpv.getNative("metadata") || {}
  for (const key of Object.keys(metadata)) {
    if (typeof metadata[key] === "string") tags[key.toLowerCase()] = metadata[key].trim()
  }

  const ids = playlistKeys(entries)
  const live = new Set(ids)
  for (const id of known.keys()) if (!live.has(id)) known.delete(id)
  for (const id of ids) if (!known.has(id)) known.set(id, {})
  const changed = !catalog || !sameKeys(ids, catalog.ids)
  if (changed) {
    pending = !!readEntry
    setArtwork("")
  }
  if (readEntry && loadMetadata && pending) {
    enrich(entries, ids)
    const latest = mpv.getNative("playlist")
    if (!Array.isArray(latest) || !sameKeys(ids, playlistKeys(latest)) ||
        current !== mpv.getNumber("playlist-pos") || !active || !audioWindow.isOpen()) {
      setArtwork("")
      catalog = null
      return false
    }
  }
  const duration = mpv.getNumber("duration")
  if (tags.album) known.get(ids[current]).liveAlbum = tags.album
  const collection = collectionFor(entries, tags, ids)
  const prefixes = entries.map(item => trackPrefix(item.title || basename(item.filename)))
  const numbers = prefixes.map(match => Number(match?.[1]))
  const numbered = numbers.map((number, i) => prefixes[i] && (
    /^0\d/.test(prefixes[i][1]) || numbers[i - 1] === number - 1 || numbers[i + 1] === number + 1
  ))
  function cleanTag(value, index) {
    const tagged = trackPrefix(value || "")
    return tagged && numbered[index] && Number(tagged[1]) === numbers[index]
      ? value.slice(tagged[0].length) : value
  }
  const title = cleanTag(tags.title, current)
  const tracks = entries.map((item, index) => {
    const info = known.get(ids[index])
    // Freeze row labels on first display. Richer tags go in Now Playing.
    if (!info.title) {
      info.title = (index === current && title) || displayTitle(item, collection, numbered[index]) || "Track " + (index + 1)
      known.set(ids[index], info)
    }
    if (index === current && Number.isFinite(duration) && duration > 0) info.duration = duration
    return {
      title: cleanTag(info.tags?.title, index) || info.title,
      duration: info.duration || (Number.isFinite(item.duration) && item.duration > 0 ? item.duration : null)
    }
  })

  // A replacement can keep the same row index. Send an opaque token so the
  // view can reset scrolling and seeking without receiving the file path.
  const trackToken = catalog && catalog.ids[catalog.current] === ids[current]
    ? catalog.trackToken : revision + 1
  const data = {
    current, trackToken, collection: collection.title.trim() || "Playlist", collectionArtist: collection.artist,
    title: title || tracks[current].title, artist: tags.artist || collection.artist, tracks
  }
  const json = JSON.stringify(data)
  if (changed || catalog.json !== json) {
    revision++
    // IINA 1.5.2 embeds messages in a JavaScript template literal. Encode
    // arbitrary titles before crossing that bridge, including $ and backticks.
    catalog = { json, ids, current, trackToken, encoded: encodeURIComponent(json) }
  }
  lastScan = Date.now()
  return true
}

function sync(request) {
  if (!active || !audioWindow.isOpen()) return
  // IINA may present Music Mode after file-loaded. Raise the existing
  // window once on a later heartbeat, dropping stale requests.
  if (foregroundSince !== null) {
    const age = Date.now() - foregroundSince
    if (age >= 250) {
      foregroundSince = null
      if (age <= 1000 && isAudio(mpv.getNative("track-list"))) audioWindow.open()
    }
  }
  if (!catalog || pending || Date.now() - lastScan >= 1500 ||
      catalog.current !== mpv.getNumber("playlist-pos")) {
    if (!isAudio(mpv.getNative("track-list")) || !scan(true)) return
  }
  const elapsed = mpv.getNumber("time-pos")
  const state = {
    revision,
    elapsed: Number.isFinite(elapsed) ? Math.max(0, elapsed) : 0,
    paused: mpv.getFlag("pause"),
    muted: mpv.getFlag("mute")
  }
  if (!request || request.revision !== revision) state.catalog = catalog.encoded
  if (!request || request.artVersion !== artVersion) {
    state.artVersion = artVersion
    state.image = artwork
  }
  audioWindow.postMessage("state", state)
}

function control(message) {
  if (!message || !active || !audioWindow.isOpen() || !catalog ||
      !isAudio(mpv.getNative("track-list")) || !scan() || message.revision !== revision) return
  const current = catalog.current
  const duration = known.get(catalog.ids[current]).duration
  switch (message.action) {
    case "play":
      if (mpv.getFlag("pause")) core.resume()
      else core.pause()
      break
    case "mute":
      core.audio.muted = !mpv.getFlag("mute")
      break
    case "seek":
      if (duration && Number.isFinite(message.value)) {
        const target = Math.max(0, Math.min(duration - 0.05, message.value))
        const elapsed = mpv.getNumber("time-pos")
        if (Number.isFinite(elapsed)) core.seek(target - elapsed, true)
      }
      break
    case "previous":
      if (current === 0 || mpv.getNumber("time-pos") >= 3) core.seekTo(0)
      else playlist.playPrevious()
      break
    case "next":
      if (current + 1 < catalog.ids.length) playlist.playNext()
      break
    case "select":
      if (!Number.isInteger(message.value) || message.value < 0 || message.value >= catalog.ids.length) return
      if (message.value === current) core.seekTo(0)
      else playlist.play(message.value)
      if (mpv.getFlag("pause")) core.resume()
      break
  }
}

event.on("iina.window-will-close", deactivate)
event.on("iina.file-loaded", () => {
  if (!isAudio(mpv.getNative("track-list"))) {
    deactivate()
    return
  }

  lastScan = 0
  // Keep the same window across tracks. Respect manual dismissal.
  if (active) {
    if (catalog && audioWindow.isOpen()) {
      // Only a complete playlist replacement gets another foreground request.
      const entries = mpv.getNative("playlist")
      if (Array.isArray(entries) && entries.length && !playlistKeys(entries).some(id => known.has(id))) {
        foregroundSince = Date.now()
      }
    }
    return
  }
  active = true
  if (!initialized) {
    audioWindow.loadFile("player.html")
    audioWindow.onMessage("sync", sync)
    audioWindow.onMessage("control", control)
    audioWindow.setProperty({ title: "Audio", resizable: true })
    audioWindow.setFrame(1242, 783, 32, 40)
    initialized = true
  }
  audioWindow.open()
  foregroundSince = Date.now()
})
