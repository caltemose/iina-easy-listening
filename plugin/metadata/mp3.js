// ID3 and MPEG Layer III. The caller provides exact range reads and file size.
// Keep this module independent of IINA, Node and browser APIs.
const LIMIT = 64 * 1024 * 1024
const fields = {
  TT2: "title", TIT2: "title", TP1: "artist", TPE1: "artist",
  TAL: "album", TALB: "album", TP2: "albumartist", TPE2: "albumartist",
  TRK: "tracknumber", TRCK: "tracknumber", TPA: "discnumber", TPOS: "discnumber",
  TCP: "compilation", TCMP: "compilation"
}

function number(bytes, start, count, syncSafe = false) {
  let value = 0
  for (let i = start; i < start + count; i++) {
    if (i >= bytes.length || (syncSafe && bytes[i] > 127)) throw new RangeError("Invalid ID3 size")
    value = value * (syncSafe ? 128 : 256) + bytes[i]
  }
  return value
}

function latin(bytes) {
  return String.fromCharCode(...bytes)
}

function text(bytes) {
  const encoding = bytes[0]
  if (encoding === 0) return latin(bytes.subarray(1)).split("\0", 1)[0].trim()
  let value = ""
  if (encoding === 3) {
    for (let i = 1; i < bytes.length && bytes[i]; i++) value += "%" + bytes[i].toString(16).padStart(2, "0")
    try { return decodeURIComponent(value).trim() } catch { return "" }
  }
  if (encoding !== 1 && encoding !== 2) return ""
  const little = encoding === 1 && bytes[1] === 255 && bytes[2] === 254
  for (let i = 1; i + 1 < bytes.length; i += 2) {
    const code = little ? bytes[i] + bytes[i + 1] * 256 : bytes[i] * 256 + bytes[i + 1]
    if (!code) break
    value += String.fromCharCode(code)
  }
  return value.trim()
}

function picture(read, offset, size, legacy) {
  // Read only the short MIME field and description, never buffer a full cover.
  const b = read(offset, Math.min(size, 32))
  if (b[0] > 3) return null
  const end = legacy ? 3 : b.indexOf(0, 1)
  if (end < 1) return null
  const format = latin(b.subarray(1, legacy ? 4 : end)).toLowerCase()
  const mime = legacy ? { jpg: "image/jpeg", png: "image/png" }[format] : format
  const type = b[end + 1]
  if ((mime !== "image/jpeg" && mime !== "image/png") || (type !== 0 && type !== 3)) return null
  const width = b[0] === 1 || b[0] === 2 ? 2 : 1
  const start = end + 2
  let desc = b.subarray(start)
  const limit = Math.min(1024, size - start)
  for (let i = 0; i + width <= limit; i += width) {
    if (i + width > desc.length) desc = read(offset + start, limit)
    if (desc[i] || (width === 2 && desc[i + 1])) continue
    const skip = start + i + width
    const length = size - skip
    if (length <= 0 || length > 8 * 1024 * 1024) return null
    return { type, mime, offset: offset + skip, length }
  }
  return null
}

function readFrames(read, version, flags, end, result, artwork) {
  const legacy = version === 2
  const modern = version === 4
  // Unsynchronisation changes byte positions. Skip unsupported transformations.
  if (version < 2 || version > 4 || flags & 128 || (legacy && flags & 64)) return
  let pos = 10
  if (flags & 64) {
    if (end < 14) return
    const extended = number(read(pos, 4), 0, 4, modern)
    if (extended < 6) return
    pos += extended + (modern ? 0 : 4)
  }
  const width = legacy ? 6 : 10
  let budget = 1024 * 1024
  for (let i = 0; i < 256 && pos + width <= end; i++) {
    const header = read(pos, width)
    const id = latin(header.subarray(0, legacy ? 3 : 4))
    if (!/^[A-Z0-9]+$/.test(id)) break
    const size = legacy ? number(header, 3, 3) : number(header, 4, 4, modern)
    pos += width
    if (!size || size > end - pos) break
    const offset = pos
    pos += size
    if (!legacy && header[9]) continue
    const key = fields[id]
    if (key && !result.tags[key] && size <= 16384 && size <= budget) {
      budget -= size
      const value = text(read(offset, size))
      if (value) result.tags[key] = value
    } else if (artwork && id === (legacy ? "PIC" : "APIC") && result.cover?.type !== 3) {
      const cover = picture(read, offset, size, legacy)
      if (cover && (!result.cover || cover.type === 3)) result.cover = cover
    }
  }
}

const rates = [44100, 48000, 32000]
const mpeg1 = [0,32,40,48,56,64,80,96,112,128,160,192,224,256,320]
const mpeg2 = [0,8,16,24,32,40,48,56,64,80,96,112,128,144,160]

function frame(b, p) {
  if (p + 4 > b.length || b[p] !== 255 || (b[p + 1] & 0xe6) !== 0xe2) return null
  const version = (b[p + 1] >> 3) & 3
  const rate = rates[(b[p + 2] >> 2) & 3] / [4,0,2,1][version]
  const bitrate = (version === 3 ? mpeg1 : mpeg2)[b[p + 2] >> 4] * 1000
  if (version === 1 || !rate || !bitrate) return null
  const samples = version === 3 ? 1152 : 576
  const length = Math.floor(samples * bitrate / (8 * rate)) + ((b[p + 2] >> 1) & 1)
  return { rate, bitrate, length, samples }
}

// Three consecutive complete frames distinguish audio from stray sync bytes.
function sequence(bytes) {
  for (let p = 0; p + 4 <= bytes.length; p++) {
    const first = frame(bytes, p)
    if (!first) continue
    let q = p + first.length
    let count = 1
    let constant = true
    while (q < bytes.length) {
      const next = frame(bytes, q)
      if (!next || next.rate !== first.rate || q + next.length > bytes.length) break
      if (next.bitrate !== first.bitrate) constant = false
      count++
      q += next.length
    }
    if (count >= 3) return { ...first, p, constant }
  }
  return null
}

function timing(read, start, end) {
  const bytes = read(start, Math.min(16384, end - start))
  const first = sequence(bytes)
  if (!first) return null
  const { p, rate, samples, bitrate, length } = first
  const header = bytes.subarray(p, p + length)
  const mono = (header[3] >> 6) === 3
  const x = 4 + (samples === 1152 ? (mono ? 17 : 32) : (mono ? 9 : 17))
  const marker = latin(header.subarray(x, x + 4))
  let count
  if (marker === "Xing" || marker === "Info") {
    if (header.length < x + 12 || !(header[x + 7] & 1)) return { duration: null }
    count = number(header, x + 8, 4)
  } else if (header.length >= 54 && latin(header.subarray(36, 40)) === "VBRI") {
    count = number(header, 50, 4)
  }
  const span = end - start - p
  if (count !== undefined) {
    const minimum = Math.floor(samples * (samples === 1152 ? 32000 : 8000) / (8 * rate))
    return { duration: count && count * minimum <= span ? count * samples / rate : null }
  }
  // Without a frame count, estimate only if separated samples agree on CBR.
  if (!first.constant || end > LIMIT) return { duration: null }
  if (span > 16384) {
    for (const offset of [end - Math.floor(span / 2), end - 8192]) {
      const other = sequence(read(offset, 8192))
      if (!other?.constant || other.rate !== rate || other.bitrate !== bitrate) return { duration: null }
    }
  }
  return { duration: span * 8 / bitrate }
}

function readMp3(readAt, { size, artwork = true } = {}) {
  if (!Number.isSafeInteger(size) || size < 10) return null
  function read(offset, length) {
    if (offset < 0 || length < 0 || offset + length > Math.min(size, LIMIT)) throw new RangeError("MP3 range")
    const bytes = readAt(offset, length)
    if (!(bytes instanceof Uint8Array) || bytes.length !== length) throw new RangeError("Short MP3 read")
    return bytes
  }
  try {
    const result = { duration: null, tags: {}, cover: null }
    const head = read(0, 10)
    let start = 0
    let end = size
    if (size >= 128 && size <= LIMIT) {
      const tail = read(size - 128, 128)
      if (latin(tail.subarray(0, 3)) === "TAG") {
        end -= 128
        for (const [key, pos] of [["title", 3], ["artist", 33], ["album", 63]]) {
          const value = latin(tail.subarray(pos, pos + 30)).split("\0", 1)[0].trim()
          if (value) result.tags[key] = value
        }
        if (!tail[125] && tail[126]) result.tags.tracknumber = String(tail[126])
      }
    }
    if (latin(head.subarray(0, 3)) === "ID3") {
      const tagEnd = 10 + number(head, 6, 4, true)
      start = tagEnd + (head[3] === 4 && head[5] & 16 ? 10 : 0)
      if (start >= end || start > LIMIT - 16384) return null
      const v2 = { tags: {}, cover: null }
      readFrames(read, head[3], head[5], tagEnd, v2, artwork)
      Object.assign(result.tags, v2.tags)
      result.cover = v2.cover
    }
    const audio = timing(read, start, end)
    if (!audio) return null
    result.duration = audio.duration
    return result
  } catch (error) {
    if (error instanceof RangeError) return null
    throw error
  }
}

module.exports = readMp3
