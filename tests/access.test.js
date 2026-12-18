const test = require("node:test")
const assert = require("node:assert/strict")
const createReader = require("../plugin/metadata/access")
const readFlac = require("../plugin/metadata/flac")
const readMp3 = require("../plugin/metadata/mp3")
const { flac, picture, comments } = require("./flac-fixture")
const snapshot = require("../scripts/package")
const development = require("../plugin/Info.json")

function fakeReader(filename, bytes) {
  const item = { filename, id: 5 }
  const key = JSON.stringify([item.id, filename])
  const calls = []
  const read = createReader({
    mpv: { getNative(name) { assert.equal(name, "playlist"); return [item] } },
    file: { handle(path, mode) {
      calls.push([path, mode])
      let offset
      return {
        seekToEnd() { offset = bytes.length },
        offset() { return offset },
        seekTo(value) { offset = value },
        read(length) { return bytes.subarray(offset, offset + length) },
        close() { calls.push("closed") }
      }
    } }
  }, readFlac, readMp3)
  return { read, key, calls, item }
}

test("no opens for remote, relative, traversal, unsupported or replaced entries", () => {
  for (const path of ["https://example.invalid/a.flac", "file:///a.flac", "a.flac",
    "/test/../a.flac", "/test/a.m4a", "/test/a.flac\0.flac", "//server/a.flac",
    "https://example.invalid/a.mp3", "file:///a.mp3", "a.mp3", "/test/../a.mp3",
    "/test/a.mp3\0.mp3", "//server/a.mp3", "/test/a.mp3.wav"]) {
    const { read, key, calls } = fakeReader(path)
    assert.equal(read(0, key, true), null)
    assert.deepEqual(calls, [])
  }
  const { read, key, calls, item } = fakeReader("/test/a.flac")
  assert.equal(read(1, key, false), null)
  item.filename = "/test/b.flac"
  assert.equal(read(0, key, false), null)
  assert.deepEqual(calls, [])
})

test("a fresh read-only handle is closed on successful, short and failed reads", () => {
  const image = Buffer.from([255,216,255,224,0,255,217])
  const bytes = flac(44100, comments("TITLE=Sample"), picture(3, "image/jpeg", image))
  for (const input of [bytes, bytes.subarray(0, 8), undefined]) {
    const path = "/test/track.FLAC"
    const { read, key, calls } = fakeReader(path, input)
    const result = read(0, key, true)
    if (input === bytes) {
      assert.equal(result.image, "data:image/jpeg;base64," + image.toString("base64"))
      assert.equal(result.tags.title, "Sample")
    } else assert.equal(result, null)
    assert.deepEqual(calls, [[path, "read"], "closed"])
  }
})

test("review bundle restricts manifest and privileged API use", () => {
  const files = snapshot()
  const manifest = JSON.parse(files["Info.json"])
  assert.deepEqual(development.permissions, [])
  assert.deepEqual(manifest.permissions, ["file-system"])
  assert.notEqual(manifest.identifier, development.identifier)
  assert.equal(Object.keys(files).length, 17)
  const code = [files["main.js"], files["player.js"], files["player.html"]].join("\n")
  assert.equal(code.match(/\biina\.file\b(?!-loaded)/g)?.length, 1)
  assert.match(code, /iina\.file\.handle\(path, "read"\)/)
  assert.doesNotMatch(code, /\b(?:utils|http(?!-equiv)|ws|fetch|XMLHttpRequest|WebSocket|localStorage|indexedDB|eval)\b|require\s*\(|mpv\.(?:command|set)\b|handle\.(?:write|readToEnd)\b/)
})

test("both packages include the full license and a single copyright notice", () => {
  const licensePath = require("node:path").join(__dirname, "../LICENSE")
  const license = require("node:fs").readFileSync(licensePath, "utf8")
  for (const channel of ["review", "release"]) {
    const files = snapshot(channel)
    assert.equal(files.LICENSE, license)
    assert.equal(JSON.parse(files["Info.json"]).author.name, "Chad Altemose")
    assert.match(files.NOTICE, /Copyright © 2026 Chad Altemose/)
    assert.match(files.NOTICE, /GPL-3\.0-only/)
    for (const [name, contents] of Object.entries(files)) {
      if (name !== "NOTICE") assert.doesNotMatch(contents, /Copyright © 2026 Chad Altemose/, name)
    }
  }
})

test("release has a distinct identity and the same code and permissions as review", () => {
  const review = snapshot()
  const release = snapshot("release")
  const manifest = JSON.parse(release["Info.json"])
  assert.deepEqual(manifest, {
    ...JSON.parse(review["Info.json"]),
    identifier: "io.github.caltemose.iina-easy-listening",
    name: "Easy Listening"
  })
  assert.equal(manifest.version, development.version)
  assert.deepEqual(release, { ...review, "Info.json": release["Info.json"] })
  assert.throws(() => snapshot("other"), /Unknown package channel/)
})

test("all three variants identify the source and use the bundled offline Help page", () => {
  const files = snapshot()
  const review = JSON.parse(files["Info.json"])
  const release = JSON.parse(snapshot("release")["Info.json"])
  for (const [info, suffix, label] of [[development, ".dev", " Dev"], [review, ".review", " Review"], [release, "", ""]]) {
    assert.equal(info.identifier, "io.github.caltemose.iina-easy-listening" + suffix)
    assert.equal(info.name, "Easy Listening" + label)
    assert.equal(info.ghRepo, "caltemose/iina-easy-listening")
    assert.equal(info.ghVersion, undefined)
    assert.equal(info.preferencesPage, undefined)
    assert.equal(info.helpPage, "help.html")
    assert.match(files[info.helpPage], /Easy Listening/)
    assert.doesNotMatch(files[info.helpPage], /<script|<iframe|https?:|\bsrc\s*=/i)
  }
})

test("MP3 checks identity before opening and closes even when size or audio is invalid", () => {
  const { audio } = require("./mp3-fixture")
  const path = "/test/song.MP3"
  for (const input of [audio, Buffer.alloc(12), undefined]) {
    const { read, key, calls, item } = fakeReader(path, input)
    item.id++
    assert.equal(read(0, key, false), null)
    assert.deepEqual(calls, [])
    item.id--
    const result = read(0, key, false)
    if (input === audio) assert.equal(result.duration, audio.length / 16000)
    else assert.equal(result, null)
    assert.deepEqual(calls, [[path, "read"], "closed"])
  }
})

test("MP3 cover ranges require a valid image signature", () => {
  const { join, tag, field, audio } = require("./mp3-fixture")
  const bytes = join(tag(3, field(3, "APIC", join([0], "image/jpeg", [0,3,0], "bad"))), audio)
  const { read, key } = fakeReader("/test/song.mp3", bytes)
  const result = read(0, key, true)
  assert.equal(result.image, "")
  assert.equal(result.duration, audio.length / 16000)
})
