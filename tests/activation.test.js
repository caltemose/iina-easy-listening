const test = require("node:test")
const assert = require("node:assert/strict")
const fs = require("node:fs")
const vm = require("node:vm")
const path = require("node:path")
const manifest = require("../plugin/Info.json")
const source = fs.readFileSync(path.join(__dirname, "../plugin", manifest.entry), "utf8")

const audio = { type: "audio" }
const cover = { type: "video", albumart: true }
const video = { type: "video", albumart: false }

function player() {
  const events = {}
  let visible = false
  let tracks
  const calls = []
  const setup = []
  const iina = {
    event: { on(name, fn) { events[name] = fn } },
    mpv: { getNative(key) { assert.equal(key, "track-list"); return tracks } },
    standaloneWindow: {
      onMessage() {},
      loadFile(file) { setup.push(file) },
      setProperty(options) { setup.push({ ...options }) },
      setFrame(...frame) { setup.push(frame) },
      open() { visible = true; calls.push("open") },
      close() { visible = false; calls.push("close") },
      isOpen() { return visible }
    }
  }
  vm.runInNewContext(source, { iina })
  return {
    calls,
    setup,
    load(next) { tracks = next; events["iina.file-loaded"]() },
    closeNative() { events["iina.window-will-close"]() },
    closeAudio() { visible = false }
  }
}

test("only audio initializes the local layout, preserving the frame on reopen", () => {
  const p = player()
  p.load([video, audio])
  assert.deepEqual(p.setup, [])
  p.load([audio])
  p.closeNative()
  p.load([audio, cover])
  assert.deepEqual(p.setup, ["player.html", { title: "Audio", resizable: true }, [1242, 783, 32, 40]])
})

test("plain and illustrated audio activate once per player", () => {
  for (const first of [[audio], [cover, audio]]) {
    const p = player()
    p.load(first)
    p.load([audio, cover])
    assert.deepEqual(p.calls, ["open"])
  }
})

test("video, missing tracks and artwork alone leave the player alone", () => {
  const p = player()
  for (const tracks of [null, [], [cover], [video], [audio, video, cover], [audio, {type:"video"}]]) {
    p.load(tracks)
  }
  assert.deepEqual(p.calls, [])
})

test("video and native close each end the audio session", () => {
  const p = player()
  p.load([audio])
  p.load([video, audio])
  p.load([audio])
  p.closeNative()
  p.closeNative()
  assert.deepEqual(p.calls, ["open", "close", "open", "close"])
})

test("manual close lasts through advancement and resets on native close", () => {
  const p = player()
  p.load([audio])
  p.closeAudio()
  p.load([audio])
  p.closeNative()
  p.load([audio])
  assert.deepEqual(p.calls, ["open", "open"])
})

test("native windows have independent audio sessions", () => {
  const first = player()
  const second = player()
  first.load([audio])
  second.load([audio])
  first.closeNative()
  second.load([audio, cover])
  assert.deepEqual(first.calls, ["open", "close"])
  assert.deepEqual(second.calls, ["open"])
})
