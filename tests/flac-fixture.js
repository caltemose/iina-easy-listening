function uint(value, little = false) {
  const bytes = Buffer.alloc(4)
  if (little) bytes.writeUInt32LE(value)
  else bytes.writeUInt32BE(value)
  return bytes
}

function field(text) {
  const bytes = Buffer.from(text)
  return Buffer.concat([uint(bytes.length, true), bytes])
}

function comments(...tags) {
  return [4, Buffer.concat([field("Test"), uint(tags.length, true), ...tags.map(field)])]
}

function picture(type, mime, bytes) {
  const description = Buffer.from("Cover")
  return [6, Buffer.concat([
    uint(type), uint(mime.length), Buffer.from(mime), uint(description.length), description,
    uint(100), uint(100), uint(24), uint(0), uint(bytes.length), bytes
  ])]
}

function flac(samples, ...blocks) {
  const info = Buffer.alloc(34)
  info.writeUInt16BE(4096, 0)
  info.writeUInt16BE(4096, 2)
  info.writeBigUInt64BE((44100n << 44n) | (1n << 41n) | (15n << 36n) | BigInt(samples), 10)
  const parts = [Buffer.from("fLaC")]
  const all = [[0, info], ...blocks]
  all.forEach(([type, data], index) => {
    const last = index === all.length - 1 ? 0x80000000 : 0
    parts.push(uint(last + type * 0x1000000 + data.length), data)
  })
  return Buffer.concat(parts)
}

module.exports = { flac, picture, comments, uint }
