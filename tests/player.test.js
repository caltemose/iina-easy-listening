const test = require("node:test")
const assert = require("node:assert/strict")
const fs = require("node:fs")
const path = require("node:path")
const vm = require("node:vm")

const read = file => fs.readFileSync(path.join(__dirname, "../plugin", file), "utf8")
const html = read("player.html")
const css = read("player.css")

test("player uses local scripts, styles and SVGs", () => {
  const files = [...html.matchAll(/(?:src|href)="([^"]+)"/g), ...css.matchAll(/url\("([^"]+)"\)/g)]
  for (const [, file] of files) {
    assert.match(file, /^(player\.(css|js)|assets\/icons\/[a-z-]+\.svg)$/)
    assert.ok(read(file).length)
  }
})

function player(review) {
  function element() {
    return {
      style: {}, children: [],
      append(...items) { this.children.push(...items); for (const item of items) item.parentElement = this },
      remove() { this.parentElement.children.splice(this.parentElement.children.indexOf(this), 1) },
      getAttribute(name) { return this[name] },
      removeAttribute(name) { delete this[name] },
      scrollIntoView(options) { this.revealed = options.block },
      setPointerCapture(id) { this.captured = id },
      hasPointerCapture(id) { return this.captured === id },
      getBoundingClientRect() { return { top: 0, left: 10, width: 200 } },
      setAttribute(name, value) { this[name] = value },
      addEventListener(name, fn) { this[name] = fn }
    }
  }
  const nodes = {}
  const document = {
    createElement: element,
    addEventListener() {},
    querySelector(key) { return nodes[key] ??= element() }
  }
  Object.assign(document.querySelector("ol"), { scrollHeight: 800, clientHeight: 400, scrollTop: 0 })
  nodes.bar = element()
  nodes.bar.clientHeight = 380
  document.querySelector(".thumb").parentElement = nodes.bar
  return connect(nodes, document, review)
}

test("one highlighted row agrees with title, duration and progress", () => {
  const ui = player()
  const current = ui.rows.filter(row => row["aria-current"] === "true")
  assert.equal(current.length, 1)
  const [title, duration] = current[0].children
  assert.equal(ui.h1.textContent, title.textContent)
  assert.equal(duration.textContent, "6:12")
  assert.equal(ui["#duration"].textContent, "06:12")
  assert.equal(ui["#elapsed"].textContent, "05:00")
  assert.equal(parseFloat(ui[".progress"].style.width), 100 * 300 / 372)
})

test("scroll indicator reaches the end and hides when tracks fit", () => {
  const ui = player()
  const thumb = ui[".thumb"]
  assert.equal(thumb.style.height, "190px")
  ui.ol.scrollTop = 400
  ui.ol.scroll()
  assert.equal(thumb.style.transform, "translateY(190px)")
  ui.ol.clientHeight = 800
  ui.ol.scroll()
  assert.equal(thumb.hidden, true)
})

const pointer = { pointerId: 1, isPrimary: true, pointerType: "mouse", button: 0,
  clientY: 100, clientX: 110, preventDefault() {} }

// Run both scripts in separate contexts and serialize messages like the IINA bridge.
function connect(ui, document, review) {
  const events = {}, host = {}, web = {}
  const p = {
    "playlist-pos": 6, "time-pos": 300, duration: 372, pause: true, mute: false,
    "track-list": [{ type: "audio" }],
    metadata: { TITLE: "Sample", Artist: "Artist" },
    playlist: Array.from({ length: 8 }, (_, id) => ({ id, filename: "Collection/Track " + id + ".wav" }))
  }
  let visible = false
  let now = 10000
  function change(index) {
    p["playlist-pos"] = index
    p["time-pos"] = 0
    p.metadata = {}
    events["iina.file-loaded"]()
  }
  const copy = data => JSON.parse(JSON.stringify(data))
  const iina = {
    file: review?.file,
    event: { on(name, fn) { events[name] = fn } },
    mpv: { getFlag: key => p[key], getNumber: key => p[key], getNative: key => p[key] },
    playlist: {
      play: change,
      playNext() { change(p["playlist-pos"] + 1) },
      playPrevious() { change(p["playlist-pos"] - 1) }
    },
    core: {
      resume() { p.pause = false }, pause() { p.pause = true },
      seekTo(seconds) { p["time-pos"] = seconds },
      seek(delta, exact) {
        assert.equal(exact, true)
        p["time-pos"] += delta
        p.seeks = (p.seeks || 0) + 1
      },
      audio: { set muted(value) { p.mute = value } }
    },
    standaloneWindow: {
      loadFile() {}, setFrame() {}, setProperty() {},
      open() { visible = true; ui.opens = (ui.opens || 0) + 1 },
      close() { visible = false }, isOpen() { return visible },
      onMessage(name, fn) { host[name] = fn },
      postMessage(name, data) {
        assert.doesNotMatch(JSON.stringify(data), /[`$]/)
        web[name](copy(data))
      }
    }
  }
  const source = review ? require("../scripts/package")()["main.js"] : read("main.js")
  vm.runInNewContext(source, { iina, Uint8Array, Date: { now: () => now } })
  events["iina.file-loaded"]()
  vm.runInNewContext(read("player.js"), {
    document, ResizeObserver: class { observe() {} },
    setInterval(fn) { ui.sync = (ms = 250) => { now += ms; fn() } },
    iina: {
      onMessage(name, fn) { web[name] = fn },
      postMessage(name, data) { host[name](copy(data)) }
    }
  })
  Object.defineProperty(ui, "rows", { get: () => ui.ol.children.map(item => item.children[0]) })
  return Object.assign(ui, { p, change, close: () => iina.standaloneWindow.close() })
}

test("raise Audio once after opening or replacing a collection, never on advance or append", () => {
  const ui = player()
  assert.equal(ui.opens, 1)
  ui.sync()
  assert.equal(ui.opens, 2)
  ui.change(7)
  ui.sync()
  ui.p.playlist.push({ id: 8, filename: "Collection/Extra.wav" })
  ui.change(8)
  ui.sync()
  assert.equal(ui.opens, 2)
  ui.p.playlist = [{ id: 9, filename: "Other/Song.wav" }]
  ui.change(0)
  ui.sync()
  ui.sync()
  assert.equal(ui.opens, 3)
})

test("a late heartbeat, dismissal or video cannot raise Audio", () => {
  const late = player()
  late.sync(1500)
  late.sync()
  assert.equal(late.opens, 1)
  const closed = player()
  closed.close()
  closed.change(7)
  closed.sync()
  assert.equal(closed.opens, 1)
  const video = player()
  video.p["track-list"].push({ type: "video" })
  video.sync()
  assert.equal(video.opens, 1)
})

test("pause, resume and mute follow both native and custom controls", () => {
  const ui = player()
  ui["#play"].click()
  ui["#mute"].click()
  assert.equal(ui.p.pause, false)
  assert.equal(ui.p.mute, true)
  ui.sync()
  assert.equal(ui["#play img"].alt, "Pause")
  assert.equal(ui["#mute img"].src, "assets/icons/mute.svg")
  ui["#play"].click()
  assert.equal(ui.p.pause, true)
  ui.p.mute = false
  ui.sync()
  assert.equal(ui["#play img"].alt, "Play")
  assert.equal(ui["#mute img"].src, "assets/icons/speaker.svg")
})

test("replacement at the same index reveals the new track and clears the seek preview", () => {
  const ui = player()
  const row = ui.rows[6]
  row.revealed = null
  ui["#seek"].pointerdown(pointer)
  ui.p.playlist = ui.p.playlist.map(({ id }) => ({ id, filename: "New/" + id + ".wav" }))
  ui.change(6)
  ui.sync()
  assert.equal(row.revealed, "nearest")
  assert.equal(ui["#elapsed"].textContent, "00:00")
  ui["#seek"].pointerup(pointer)
  assert.equal(ui.p["time-pos"], 0)
  row.revealed = null
  ui.p.metadata = { title: "Updated title" }
  ui.sync(1500)
  assert.equal(row.revealed, null)
})

test("rapid changes in a large playlist settle on the last row and Next stops there", () => {
  const ui = player()
  const title = "Long title ".repeat(60).trim()
  ui.p.playlist = Array.from({ length: 1000 }, (_, id) => ({ id, filename: "Set/" + id + ".wav" }))
  ui.change(0)
  ui.change(500)
  ui.change(999)
  ui.p.metadata = { title }
  ui.sync()
  assert.equal(ui.h1.textContent, title)
  assert.deepEqual(ui.rows.filter(row => row["aria-current"]), [ui.rows[999]])
  ui["#next"].click()
  assert.equal(ui.p["playlist-pos"], 999)
})

test("previous restarts after three seconds, then steps back", () => {
  const ui = player()
  ui.p["time-pos"] = 3
  ui["#previous"].click()
  assert.equal(ui.p["time-pos"], 0)
  assert.equal(ui.p["playlist-pos"], 6)
  ui["#previous"].click()
  ui.sync()
  assert.equal(ui.rows[5]["aria-current"], "true")
  ui["#next"].click()
  ui.sync()
  assert.equal(ui.rows[6].revealed, "nearest")
  assert.equal(ui.rows[5]["aria-current"], undefined)
})

test("dragging previews a seek before committing, unknown duration disables seeking", () => {
  const ui = player()
  const seek = ui["#seek"]
  seek.pointerdown(pointer)
  seek.pointermove({ ...pointer, clientX: 60 })
  ui.sync()
  assert.equal(ui["#elapsed"].textContent, "01:33")
  assert.equal(ui.p["time-pos"], 300)
  seek.pointerup({ ...pointer, clientX: 60 })
  seek.lostpointercapture(pointer)
  assert.equal(ui.p["time-pos"], 93)
  ui.p.duration = 0
  ui.change(7)
  ui.sync()
  assert.equal(seek.disabled, true)
  assert.equal(ui["#duration"].textContent, "—:—")
})

test("releasing an old seek after native advancement leaves the new track alone", () => {
  const ui = player()
  const seek = ui["#seek"]
  seek.pointerdown(pointer)
  ui.change(7)
  ui.sync()
  seek.pointerup(pointer)
  assert.equal(ui.p["time-pos"], 0)
})

test("metadata, durations and collection survive native advancement and playlist edits", () => {
  const ui = player()
  assert.equal(ui.rows[7].children[1].textContent, "—:—")
  ui.change(7)
  ui.p.metadata = { title: "A `track` ${title} 🎼", artist: "Second" }
  ui.p.duration = 80
  ui.sync()
  assert.equal(ui.h1.textContent, ui.p.metadata.title)
  assert.equal(ui["header .artist"].textContent, "Second")
  assert.equal(ui.h2.textContent, "Collection")
  assert.equal(ui.rows[6].children[0].textContent, "Sample")
  assert.equal(ui.rows[6].children[1].textContent, "6:12")
  assert.equal(ui.rows[7].children[1].textContent, "1:20")
  ui.p.playlist = [ui.p.playlist[7]]
  ui.change(0)
  ui.p.metadata = { album: "Album", ALBUM_ARTIST: "Group" }
  ui.sync()
  assert.equal(ui.rows.length, 1)
  assert.equal(ui.h2.textContent, "Album")
  assert.equal(ui[".collection .artist"].textContent, "Group")
})

test("stale rows, dismissed windows and video cannot drive playback", () => {
  const ui = player()
  ui.p.playlist.reverse()
  ui.rows[2].click({ detail: 1 })
  assert.equal(ui.p["playlist-pos"], 6)
  ui.sync()
  ui.p["track-list"].push({ type: "video" })
  ui["#play"].click()
  assert.equal(ui.p.pause, true)
  ui.p["track-list"].pop()
  ui.close()
  ui["#mute"].click()
  assert.equal(ui.p.mute, false)
})

test("dragging rows and scrollbar leaves selection alone until a tap", () => {
  const ui = player()
  const row = ui.rows[2]
  row.pointerdown(pointer)
  row.pointermove({ ...pointer, clientY: 60 })
  row.click({ detail: 1 })
  assert.equal(ui.ol.scrollTop, 40)
  ui.bar.pointerdown(pointer)
  ui.bar.pointermove({ ...pointer, clientY: 400 })
  assert.equal(ui.ol.scrollTop, 400)
  assert.equal(ui.p["playlist-pos"], 6)
  row.pointerdown(pointer)
  row.click({ detail: 1 })
  ui.sync()
  assert.equal(row["aria-current"], "true")
  assert.equal(ui["#play img"].alt, "Pause")
})

test("click seeks once from the latest position even if playback advanced during the press", () => {
  const ui = player()
  ui.p["time-pos"] = 10
  ui.p.pause = false
  const seek = ui["#seek"]
  seek.pointerdown(pointer)
  ui.p["time-pos"] = 10.4
  ui.sync()
  seek.pointerup(pointer)
  seek.lostpointercapture(pointer)
  ui.sync()
  assert.equal(ui.p.seeks, 1)
  assert.equal(ui.p["time-pos"], 186)
  assert.equal(ui["#elapsed"].textContent, "03:06")
  assert.equal(ui.p.pause, false)
  seek.pointerdown(pointer)
  seek.pointercancel(pointer)
  seek.pointerup(pointer)
  assert.equal(ui.p.seeks, 1)
})

test("album tags and cleaned filenames are displayed before the second track plays", () => {
  const ui = player()
  ui.p.playlist = [
    { id: 20, filename: "Band - Record/Band - Record - 01 Intro.flac" },
    { id: 21, filename: "Band - Record/Band - Record - 02 Part One - Reprise.flac" },
    { id: 22, filename: "Band - Record/03.wav", title: "Band - Record - 03 Finale", duration: 212 }
  ]
  ui.change(0)
  ui.p.metadata = { album: "Record", album_artist: "Band", artist: "Guest", title: "Prelude" }
  ui.sync()
  assert.equal(ui.h2.textContent, "Record")
  assert.equal(ui[".collection .artist"].textContent, "Band")
  assert.equal(ui["header .artist"].textContent, "Guest")
  assert.equal(ui.h1.textContent, "Prelude")
  assert.equal(ui.rows[1].children[0].textContent, "Part One - Reprise")
  assert.equal(ui.rows[2].children[0].textContent, "Finale")
  assert.equal(ui.rows[2].children[1].textContent, "3:32")
  ui.change(1)
  ui.p.metadata = { artist: "Another guest", title: "Tagged title" }
  ui.sync()
  assert.equal(ui.h2.textContent, "Record")
  assert.equal(ui[".collection .artist"].textContent, "Band")
  assert.equal(ui.h1.textContent, "Tagged title")
})

test("collection text falls back to a filename or Playlist without inventing a credit", () => {
  for (const [files, expected] of [
    [["/mock/Side.A.wav"], "Side.A"], [[""], "Playlist"], [["a.wav", "b.wav"], "Playlist"]
  ]) {
    const ui = player()
    ui.p.playlist = files.map((filename, id) => ({ id, filename }))
    ui.change(0)
    ui.sync()
    assert.equal(ui.h2.textContent, expected)
    assert.equal(ui[".collection .artist"].textContent, "")
  }
})

test("untagged folder names split without truncating ordinary track titles", () => {
  const ui = player()
  ui.p.playlist = ["First", "1984 - Live"].map((name, id) => ({
    id, filename: "Artist - Album - Deluxe/" + name + ".wav"
  }))
  ui.change(0)
  ui.sync()
  assert.equal(ui.h2.textContent, "Album - Deluxe")
  assert.equal(ui[".collection .artist"].textContent, "Artist")
  assert.equal(ui.rows[1].children[0].textContent, "1984 - Live")
})

test("compilation shows album alone and keeps both CD numbering formats out of rows", () => {
  for (const separator of [" ", ". "]) {
    const ui = player()
    ui.p.playlist = ["First", "Second - Remix", "Finale"].map((title, i) => ({
      id: 40 + i, filename: "Collection/0" + (i + 1) + separator + title + ".flac"
    }))
    ui.change(0)
    ui.p.metadata = { album: "Collection", artist: "First performer", title: "01" + separator + "First" }
    ui.sync()
    assert.equal(ui.h1.textContent, "First")
    const labels = () => ui.rows.map(row => row.children[0].textContent)
    assert.deepEqual(labels(), ["First", "Second - Remix", "Finale"])
    assert.equal(ui[".collection .artist"].textContent, "")
    ui.change(1)
    ui.p.metadata = { album: "Collection", artist: "Second performer", title: "Second" }
    ui.sync()
    assert.equal(ui.h2.textContent, "Collection")
    assert.equal(ui[".collection .artist"].textContent, "")
    assert.equal(ui["header .artist"].textContent, "Second performer")
    assert.equal(ui.h1.textContent, "Second")
    assert.deepEqual(labels(), ["First", "Second - Remix", "Finale"])
  }
})

test("compilation markers suppress collection credits even with a named folder", () => {
  for (const tags of [{ albumartist: "Various Artists" }, { compilation: "1", albumartist: "Band" }]) {
    const ui = player()
    ui.p.playlist = ["First", "Second"].map((title, id) => ({ id, filename: "Band - Hits/" + title + ".mp3" }))
    ui.change(0)
    ui.p.metadata = { ...tags, artist: "Singer", album: "Hits" }
    ui.sync()
    assert.equal(ui.h2.textContent, "Hits")
    assert.equal(ui[".collection .artist"].textContent, "")
    assert.equal(ui["header .artist"].textContent, "Singer")
  }
})

test("numbering continues after 09 without removing meaningful leading numbers", () => {
  const ui = player()
  ui.p.playlist = ["09 Nine", "10 Ten", "11 Eleven", "99 Red Balloons", "1984"].map((title, id) =>
    ({ id, filename: "Album/" + title + ".mp3" }))
  ui.change(0)
  ui.sync()
  assert.deepEqual(ui.rows.map(row => row.children[0].textContent),
    ["Nine", "Ten", "Eleven", "99 Red Balloons", "1984"])
})

test("live tags can reveal mixed albums without changing a named playlist", () => {
  const ui = player()
  ui.p.playlist = [1, 2].map(id => ({ id, filename: "/mock/Mixes/" + id + ".mp3" }))
  for (const index of [0, 1, 0]) {
    ui.change(index)
    ui.p.metadata = { album: index ? "Second" : "First", albumartist: "Band" }
    ui.sync()
  }
  assert.equal(ui.h2.textContent, "Mixes")
  assert.equal(ui[".collection .artist"].textContent, "")
  for (const item of ui.p.playlist) item["playlist-path"] = "/mock/Party.m3u"
  ui.change(1)
  ui.sync()
  assert.equal(ui.h2.textContent, "Party")
})

test("mixed FLAC folders keep their full folder name across batches and track changes", () => {
  const { flac, comments } = require("./flac-fixture")
  const folder = "/mock/Mixes - Favorites"
  const entries = Array.from({ length: 5 }, (_, id) => ({ id, filename: folder + "/" + id + ".flac" }))
  let opens = 0
  const ui = player({ file: { handle(path) {
    opens++
    const album = path === entries[4].filename ? "Second" : "First"
    const bytes = flac(44100, comments("ALBUM=" + album, "ALBUMARTIST=Band"))
    let pos
    return {
      seekTo(value) { pos = value },
      read(length) { return bytes.subarray(pos, pos + length) },
      close() {}
    }
  } } })
  ui.p.playlist = entries
  for (const index of [0, 4]) {
    ui.change(index)
    ui.p.metadata = { album: index ? "Second" : "First", artist: "Singer", albumartist: "Band" }
    ui.sync()
    assert.equal(ui.h2.textContent, "Mixes - Favorites")
    assert.equal(ui[".collection .artist"].textContent, "")
    assert.equal(ui["header .artist"].textContent, "Singer")
  }
  assert.equal(opens, 5)
})

test("review package preloads FLAC metadata and reuses one cover until the playlist changes", () => {
  const { flac, picture, comments } = require("./flac-fixture")
  const image = Buffer.from([255,216,255,224,0,255,217])
  const entries = Array.from({ length: 6 }, (_, id) => ({ id, filename: "/mock/" + id + ".flac" }))
  const sources = new Map(entries.map(({ id, filename }) => [filename,
    flac((60 + id) * 44100, comments("ALBUM=Suite", "TITLE=Piece " + id, "ALBUMARTIST=Band"),
      picture(3, "image/jpeg", image))]))
  const opens = []
  let closes = 0
  const ui = player({ file: { handle(path, mode) {
    opens.push([path, mode])
    const data = sources.get(path)
    let pos
    return {
      seekTo(value) { pos = value },
      read(length) { return data.subarray(pos, pos + length) },
      close() { closes++ }
    }
  } } })
  ui.p.playlist = entries
  ui.change(0)
  ui.sync()
  assert.equal(opens.length, 4)
  ui.sync()
  assert.equal(ui.rows[5].children[0].textContent, "Piece 5")
  assert.equal(ui.rows[5].children[1].textContent, "1:05")
  assert.equal(ui.rows[0].children[1].textContent, "6:12")
  assert.equal(ui[".art img"].src, "data:image/jpeg;base64," + image.toString("base64"))
  ui.change(1)
  ui.sync()
  assert.equal(ui.h2.textContent, "Suite")
  assert.equal(ui[".collection .artist"].textContent, "Band")
  assert.equal(opens.length, 7)
  assert.equal(closes, opens.length)
  assert.ok(opens.every(([path, mode]) => sources.has(path) && mode === "read"))
  ui.p.playlist = [entries[1], { id: 9, filename: "/mock/unreadable.flac" }]
  ui.change(0)
  ui.sync()
  assert.equal(ui[".art img"].src, "assets/icons/folder.svg")
  assert.equal(closes, opens.length)
  ui.close()
  ui.p.playlist = entries
  ui.change(0)
  ui.sync()
  assert.equal(opens.length, 8)
})

test("review build shares MP3 artwork across a mixed-format album and respects live timing", () => {
  const { flac, comments } = require("./flac-fixture")
  const { join, field, tag, audio } = require("./mp3-fixture")
  const image = Buffer.from([255,216,255,224,0,255,217])
  const mp3 = album => join(tag(3, field(3, "TALB", "\0" + album),
    field(3, "TPE2", "\0Band"), field(3, "TIT2", "\0Second"),
    field(3, "APIC", join([0], "image/jpeg", [0,0,0], image))), audio)
  const sources = new Map([
    ["/mock/Mix/a.flac", flac(44100, comments("ALBUM=Suite", "ALBUMARTIST=Band"))],
    ["/mock/Mix/b.MP3", mp3("Suite")],
    ["/mock/Mix/c.mp3", mp3("Other")]
  ])
  const calls = []
  const ui = player({ file: { handle(path, mode) {
    calls.push([path, mode])
    const bytes = sources.get(path)
    let pos
    return {
      seekToEnd() { pos = bytes.length },
      offset() { return pos },
      seekTo(value) { pos = value },
      read(length) { return bytes.subarray(pos, pos + length) },
      close() {}
    }
  } } })
  const entries = Array.from(sources.keys(), (filename, id) => ({ filename, id }))
  ui.p.playlist = entries.slice(0, 2)
  ui.change(0)
  ui.sync()
  assert.equal(ui.h2.textContent, "Suite")
  assert.equal(ui[".collection .artist"].textContent, "Band")
  assert.equal(ui.rows[1].children[0].textContent, "Second")
  assert.equal(ui.rows[1].children[1].textContent, "0:02")
  assert.equal(ui[".art img"].src, "data:image/jpeg;base64," + image.toString("base64"))
  ui.change(1)
  ui.sync()
  assert.equal(ui.rows[1].children[1].textContent, "6:12")
  assert.deepEqual(calls, [0,1,1].map(i => [entries[i].filename, "read"]))
  ui.p.playlist = entries
  ui.change(2)
  ui.sync()
  assert.equal(ui.h2.textContent, "Mix")
  assert.equal(ui[".art img"].src, "assets/icons/folder.svg")
  assert.equal(calls.length, 4)
})

test("MP3 album credit requires agreement across batches when album artist is absent", () => {
  const { join, tag, field, audio } = require("./mp3-fixture")
  for (const last of ["Band", "Guest", "", "compilation", "no album"]) {
    const ui = player({ file: { handle(path) {
      const final = path.endsWith("/4.mp3")
      const artist = final && last !== "compilation" && last !== "no album" ? last : "Band"
      const album = last === "no album" ? [] : [field(3, "TALB", "\0Record")]
      const bytes = join(tag(3, ...album, field(3, "TPE1", "\0" + artist),
        ...(final && last === "compilation" ? [field(3, "TCMP", [0,49])] : [])), audio)
      let pos
      return {
        seekToEnd() { pos = bytes.length },
        offset() { return pos },
        seekTo(value) { pos = value },
        read(length) { return bytes.subarray(pos, pos + length) },
        close() {}
      }
    } } })
    ui.p.playlist = Array.from({ length: 5 }, (_, id) =>
      ({ id, filename: "/mock/Folder/" + id + ".mp3", "playlist-path": "/mock/Folder/" }))
    ui.change(0)
    ui.p.metadata = last === "no album" ? { artist: "Band" } : { artist: "Band", album: "Record" }
    ui.sync()
    assert.equal(ui[".collection .artist"].textContent, "")
    ui.sync()
    assert.equal(ui.h2.textContent, last === "no album" ? "Folder" : "Record")
    assert.equal(ui[".collection .artist"].textContent, last === "Band" || last === "no album" ? "Band" : "")
  }
})

test("recursive folder labels preserve named playlists and avoid unrelated paths", () => {
  for (const [source, root, expected] of [
    ["", "mp3", "mp3"], ["/mock/mp3/child/", "mp3", "mp3"],
    ["/mock/Party.m3u", "mp3", "Party"], ["", "mp3-other", "Playlist"]
  ]) {
    const ui = player()
    ui.p.playlist = [
      { id: 1, filename: "/mock/mp3/child/a.mp3", "playlist-path": source },
      { id: 2, filename: "/mock/" + root + "/b.mp3" }
    ]
    ui.change(0)
    ui.sync()
    assert.equal(ui.h2.textContent, expected)
    assert.equal(ui[".collection .artist"].textContent, "")
  }
})
