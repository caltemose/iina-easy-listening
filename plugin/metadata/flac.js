// Native FLAC metadata blocks (RFC 9639, section 8). The caller supplies
// readAt(offset, length) -> Uint8Array. No paths, player state or file I/O.
const MAX_COMMENTS = 1024 * 1024
const MAX_COVER = 8 * 1024 * 1024

function readFlac(readAt, { artwork = true } = {}) {
  function read(offset, size) {
    const bytes = readAt(offset, size)
    if (!(bytes instanceof Uint8Array) || bytes.length !== size) throw new RangeError("Short FLAC read")
    return new DataView(bytes.buffer, bytes.byteOffset, size)
  }

  try {
    const header = read(0, 42)
    if (header.getUint32(0) !== 0x664c6143 || (header.getUint32(4) & 0x7fffffff) !== 34) return null
    const rate = header.getUint32(18) >>> 12
    const samples = (header.getUint8(21) & 15) * 4294967296 + header.getUint32(22)
    const result = { duration: rate && samples ? samples / rate : null, tags: {}, cover: null }

    let last = header.getUint8(4) & 128
    let offset = 42
    // Never follow an unbounded chain of empty metadata blocks.
    let commentBudget = MAX_COMMENTS
    for (let i = 0; !last && i < 256; i++) {
      const block = read(offset, 4)
      const type = block.getUint8(0) & 127
      const size = block.getUint32(0) & 0xffffff
      last = block.getUint8(0) & 128
      offset += 4
      if (type === 0 || type === 127) return null
      if (type === 4 && size <= commentBudget) {
        commentBudget -= size
        readComments(read(offset, size), result.tags)
      } else if (type === 6 && artwork && result.cover?.type !== 3 && size >= 32) {
        const cover = pictureRange(read, offset, size)
        if (cover && (!result.cover || cover.type === 3)) result.cover = cover
      }
      offset += size
    }
    return last ? result : null
  } catch (error) {
    if (error instanceof RangeError) return null
    throw error
  }
}

function readComments(view, tags) {
  let pos = 4 + view.getUint32(0, true) // Skip vendor string.
  const count = view.getUint32(pos, true)
  pos += 4
  for (let i = 0; i < count && i < 4096; i++) {
    const size = view.getUint32(pos, true)
    pos += 4
    if (size > view.byteLength - pos) throw new RangeError("Truncated FLAC tag")
    const start = pos
    pos += size
    if (size > 16384) continue
    // JavaScriptCore doesn't require a browser TextDecoder for this path.
    let encoded = ""
    for (let j = start; j < pos; j++) encoded += "%" + view.getUint8(j).toString(16).padStart(2, "0")
    let field
    try { field = decodeURIComponent(encoded) } catch { continue }
    const split = field.indexOf("=")
    if (split < 1) continue
    const key = field.slice(0, split).toLowerCase().replace(/[ _]/g, "")
    const value = field.slice(split + 1).trim()
    if (value && /^(title|artist|album|albumartist|compilation|tracknumber|discnumber)$/.test(key)) {
      if (!tags[key]) tags[key] = value
    }
  }
}

// Keep only a byte range for the selected image. Scanning an album should
// not load the same multi-megabyte cover once for every track.
function pictureRange(read, offset, size) {
  const header = read(offset, 8)
  const type = header.getUint32(0)
  if (type !== 3 && type !== 0) return null
  const mimeLength = header.getUint32(4)
  if (mimeLength > 32 || 32 + mimeLength > size) return null
  const fields = read(offset + 8, mimeLength + 4)
  let mime = ""
  for (let i = 0; i < mimeLength; i++) mime += String.fromCharCode(fields.getUint8(i))
  mime = mime.toLowerCase()
  if (mime !== "image/jpeg" && mime !== "image/png") return null
  const dataStart = 32 + mimeLength + fields.getUint32(mimeLength)
  if (dataStart > size) return null
  const length = read(offset + dataStart - 4, 4).getUint32(0)
  if (!length || length > MAX_COVER || length !== size - dataStart) return null
  return { type, mime, offset: offset + dataStart, length }
}

module.exports = readFlac
