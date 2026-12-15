const test = require("node:test")
const assert = require("node:assert/strict")
const readFlac = require("../plugin/metadata/flac")

const { flac, picture, comments, uint } = require("./flac-fixture")
const reader = bytes => (start, length) => bytes.subarray(start, start + length)

test("FLAC reads fractional duration and UTF-8 tags from synthetic metadata", () => {
  const bytes = flac(44100 * 125.5, comments("TITLE=Café 🎵", "Artist=Guest", "ALBUM ARTIST=Ensemble",
    "ALBUM=Suite", "TRACKNUMBER=03", "COMPILATION=1", "comment=ignored"))
  assert.deepEqual(readFlac(reader(bytes)), {
    duration: 125.5, cover: null,
    tags: { title: "Café 🎵", artist: "Guest", albumartist: "Ensemble",
      album: "Suite", tracknumber: "03", compilation: "1" }
  })
})

test("FLAC handles 36-bit sample counts, zero samples and no optional blocks", () => {
  assert.equal(readFlac(reader(flac(2 ** 33 + 7))).duration, (2 ** 33 + 7) / 44100)
  assert.equal(readFlac(reader(flac(0))).duration, null)
})

test("FLAC locates the front image without reading padding, image bodies or audio", () => {
  const front = Buffer.alloc(64000, 17)
  const bytes = flac(44100, [1, Buffer.alloc(40000)], picture(0, "image/png", Buffer.alloc(5000)),
    picture(3, "image/jpeg", front), comments("title=Example"))
  let total = 0
  const { cover, tags } = readFlac((start, length) => {
    assert.ok(start + length <= bytes.length)
    total += length
    return reader(bytes)(start, length)
  })
  assert.ok(total < 300)
  assert.equal(tags.title, "Example")
  assert.equal(cover.mime, "image/jpeg")
  assert.equal(cover.type, 3)
  assert.deepEqual(reader(bytes)(cover.offset, cover.length), front)
  assert.equal(readFlac(reader(bytes), { artwork: false }).cover, null)
})

test("FLAC skips linked images, unsupported image types and invalid picture lengths", () => {
  const invalid = picture(3, "image/jpeg", Buffer.from("test"))
  invalid[1].writeUInt32BE(0xffffffff, invalid[1].length - 8)
  const bytes = flac(44100, picture(3, "-->", Buffer.from("unused")),
    picture(3, "image/svg+xml", Buffer.from("unused")), invalid, comments("album=Record"))
  assert.deepEqual(readFlac(reader(bytes)), { duration: 1, tags: { album: "Record" }, cover: null })
})

test("FLAC rejects truncated headers and corrupt comment lengths", () => {
  const bytes = flac(44100, comments("title=Short"))
  for (let end = 0; end < bytes.length; end++) {
    assert.equal(readFlac(reader(bytes.subarray(0, end))), null)
  }
  assert.equal(readFlac(reader(flac(1, [4, uint(0xffffffff, true)]))), null)
  assert.equal(readFlac(reader(Buffer.alloc(42))), null)
})
