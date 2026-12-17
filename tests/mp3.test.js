const test = require("node:test")
const assert = require("node:assert/strict")
const readMp3 = require("../plugin/metadata/mp3")

const { join, field, tag, frame, audio } = require("./mp3-fixture")
const parse = (b, options) => readMp3((o,n) => b.subarray(o,o+n), { size: b.length, ...options })

test("MP3 reads legacy ID3v2.2, recovers after leading junk and excludes tags from CBR", () => {
  const b = join(tag(2, field(2,"TT2","\0Café"), field(2,"TP1","\0Band"),
    field(2,"PIC", join([0],"PNG",[3,0,137,80,78,71]))), Buffer.alloc(177), audio)
  const { tags, duration, cover } = parse(b)
  assert.deepEqual(tags, { title: "Café", artist: "Band" })
  assert.equal(duration, audio.length / 16000)
  assert.equal(cover.mime, "image/png")
  assert.equal(b[cover.offset], 137)
})

test("MP3 ID3v2.3 UTF-16 overrides ID3v1 with per-field fallback", () => {
  const tail = Buffer.alloc(128)
  tail.write("TAGOld")
  tail.write("Singer", 33)
  tail[126] = 7
  const title = join([1,255,254], Buffer.from("Été 🎵\0", "utf16le"))
  const b = join(tag(3, field(3,"TIT2",title), field(3,"TPE2","\0Group"),
    field(3,"TALB","\0Album"), field(3,"TCMP","\u00001"), field(3,"TPOS","\u00002/3")), audio, tail)
  assert.deepEqual(parse(b), { tags: { title: "Été 🎵", artist: "Singer", albumartist: "Group",
    tracknumber: "7", album: "Album", compilation: "1", discnumber: "2/3" },
    duration: audio.length / 16000, cover: null })
  assert.equal(parse(join(audio, tail)).tags.title, "Old")
})

test("MP3 ID3v2.4 reads syncsafe frames, UTF-8 and big-endian UTF-16, prefers front cover", () => {
  const jpeg = Buffer.alloc(80000, 255)
  const b = join(tag(4, field(4,"APIC",join([0],"image/png",[0,0,0,1])),
    field(4,"APIC",join([1],"image/jpeg",[0,3,255,254,65,0,0,0],jpeg)),
    field(4,"TIT2",join([3],Buffer.from("Café 🎵"))),field(4,"TPE1",[2,0,65,0,66]),
    field(4,"TRCK","\u000003/10")), audio)
  let total = 0
  const { tags, cover } = readMp3((o,n) => {
    assert.ok(o >= 0 && o+n <= b.length)
    total += n
    return b.subarray(o,o+n)
  }, { size: b.length })
  assert.deepEqual(tags, { title: "Café 🎵", artist: "AB", tracknumber: "03/10" })
  assert.ok(total < 34000)
  assert.equal(cover.type, 3)
  assert.equal(cover.mime, "image/jpeg")
  assert.deepEqual(b.subarray(cover.offset,cover.offset+cover.length), jpeg)
  assert.equal(parse(b, { artwork: false }).cover, null)
})

test("MP3 skips empty, linked, unsupported and malformed pictures", () => {
  for (const data of [[0,0,3,0], "\0-->\0\u0003\0url", "\0image/svg+xml\0\u0003\0x",
    "\0image/png\0\u0003unterminated", "\0image/png\0\u0003\0"]) {
    assert.equal(parse(join(tag(3,field(3,"APIC",data)), audio)).cover, null)
  }
})

test("MP3 uses Xing, Info and VBRI frame counts and rejects impossible counts", () => {
  for (const marker of ["Xing","Info","VBRI"]) {
    const b = Buffer.from(audio)
    b.write(marker,36)
    b.writeUInt32BE(1,40)
    const offset = marker === "VBRI" ? 50 : 44
    b.writeUInt32BE(99,offset)
    assert.equal(parse(b).duration, 99 * 1152 / 44100)
    b.writeUInt32BE(0xffffffff,offset)
    assert.equal(parse(b).duration,null)
  }
})

test("MP3 with inconsistent bitrates retains tags without guessing a duration", () => {
  for (const n of [1,55,95]) {
    const b = join(tag(3,field(3,"TIT2","\0Title")), audio.subarray(0,n*417),frame(true),audio.subarray(n*417))
    assert.deepEqual(parse(b), { duration: null, tags: { title: "Title" }, cover: null })
  }
})

test("MP3 bounds reads for oversized, invalid, short and truncated inputs", () => {
  assert.equal(parse(Buffer.alloc(4096)),null)
  assert.equal(parse(join(frame(),frame())),null)
  assert.equal(parse(join("ID3",[4,0,0,128,0,0,0],audio)),null)
  assert.equal(parse(join("ID3",[3,0,0,127,127,127,127],audio)),null)
  assert.equal(readMp3(() => new Uint8Array(2), { size: 128 }),null)
  const b = join(tag(3,field(3,"TIT2","\0Title")), audio)
  const result = readMp3((o,n) => {
    assert.ok(o+n <= b.length)
    return b.subarray(o,o+n)
  }, { size: 100 * 1024 * 1024 })
  assert.deepEqual(result, { duration: null, tags: { title: "Title" }, cover: null })
})
