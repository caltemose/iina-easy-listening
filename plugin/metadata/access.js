// Only included in the separately installed build. The caller supplies an
// index and identity, never a path to open. Resolve against this player again.
function playlistReader(iina, readFlac, readMp3) {
  return function readEntry(index, expectedKey, includeCover) {
    if (!Number.isInteger(index) || index < 0) return null
    const item = iina.mpv.getNative("playlist")?.[index]
    if (!item || JSON.stringify([item.id, item.filename]) !== expectedKey) return null
    const path = item.filename
    if (typeof path !== "string" || !path.startsWith("/") || !/\.(flac|mp3)$/i.test(path) ||
        path.includes("//") || path.includes("\0") || /\/\.{1,2}\//.test(path)) return null

    let handle
    try {
      handle = iina.file.handle(path, "read")
      if (!handle) return null
      let budget = 10 * 1024 * 1024
      function readAt(offset, length) {
        if (!Number.isSafeInteger(offset) || !Number.isSafeInteger(length) ||
            offset < 0 || length < 0 || length > budget || offset + length > 64 * 1024 * 1024) {
          throw new RangeError("Metadata read limit")
        }
        budget -= length
        handle.seekTo(offset)
        const bytes = handle.read(length)
        if (!bytes || bytes.length !== length) throw new RangeError("Short read")
        return bytes
      }

      let info
      if (/\.mp3$/i.test(path)) {
        // Measure without reading the contents. All byte reads still go through readAt.
        handle.seekToEnd()
        info = readMp3(readAt, { size: handle.offset() })
      } else {
        info = readFlac(readAt)
      }
      if (!info) return null
      const result = { tags: info.tags, duration: info.duration, hasCover: !!info.cover, image: "" }
      if (includeCover && info.cover) {
        const { mime, offset, length } = info.cover
        try {
          const bytes = readAt(offset, length)
          const jpeg = mime === "image/jpeg" && bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255
          const png = mime === "image/png" && [137,80,78,71,13,10,26,10].every((b,i) => bytes[i] === b)
          if (jpeg || png) result.image = "data:" + mime + ";base64," + base64(bytes)
        } catch {
          // An unreadable cover shouldn't discard valid timing or tags.
        }
      }
      return result
    } catch {
      return null
    } finally {
      if (handle) handle.close()
    }
  }
}

// IINA's JavaScriptCore context has no browser btoa or Node Buffer.
function base64(bytes) {
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/"
  const parts = []
  let chunk = ""
  for (let i = 0; i < bytes.length; i += 3) {
    const n = (bytes[i] << 16) | (bytes[i + 1] << 8) | bytes[i + 2]
    chunk += alphabet[n >>> 18] + alphabet[(n >>> 12) & 63] +
      (i + 1 < bytes.length ? alphabet[(n >>> 6) & 63] : "=") +
      (i + 2 < bytes.length ? alphabet[n & 63] : "=")
    if (chunk.length === 8192) {
      parts.push(chunk)
      chunk = ""
    }
  }
  return parts.join("") + chunk
}

module.exports = playlistReader
