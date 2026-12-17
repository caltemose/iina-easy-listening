const join = (...parts) => Buffer.concat(parts.map(p => typeof p === "string" ? Buffer.from(p, "latin1") : Buffer.from(p)))
function integer(n, length = 4, safe = false) {
  const b = Buffer.alloc(length)
  for (let i = length - 1; i >= 0; i--) {
    b[i] = n & (safe ? 127 : 255)
    n >>>= safe ? 7 : 8
  }
  return b
}
function field(v, id, data) {
  return join(id, integer(data.length, v === 2 ? 3 : 4, v === 4), v === 2 ? [] : [0,0], data)
}
function tag(v, ...frames) {
  const body = join(...frames)
  return join("ID3", [v,0,0], integer(body.length, 4, true), body)
}
function frame(high = false) {
  const bytes = Buffer.alloc(high ? 522 : 417)
  bytes.set([255,251,high ? 160 : 144,0])
  return bytes
}
const audio = Buffer.concat(Array(100).fill(frame()))

module.exports = { join, field, tag, frame, audio }
