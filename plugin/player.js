function time(seconds, padMinutes = false) {
  const minutes = String(Math.floor(seconds / 60))
  return (padMinutes ? minutes.padStart(2, "0") : minutes) + ":" + String(seconds % 60).padStart(2, "0")
}

const find = selector => document.querySelector(selector)
const list = find("ol")
const thumb = find(".thumb")
const bar = thumb.parentElement
const seek = find("#seek")
const playIcon = find("#play img")
const mute = find("#mute")
const rows = []
let revision = 0
let current = -1
let trackToken
let duration = 0
let scrub = null

function command(action, value) {
  if (revision) iina.postMessage("control", { action, value, revision })
}

function position(seconds) {
  const elapsed = time(Math.floor(seconds), true)
  seek.disabled = !duration
  seek.max = duration || 1
  seek.value = duration ? seconds : 0
  find("#elapsed").textContent = elapsed
  seek.setAttribute("aria-valuetext", elapsed + " of " + find("#duration").textContent)
  find(".progress").style.width = (duration ? Math.min(100, 100 * seconds / duration) : 0) + "%"
}

for (const action of ["play", "previous", "next", "mute"]) {
  find("#" + action).addEventListener("click", () => command(action))
}

// Capture a single target from the rail, independent of the range's value
// and of any playback updates that arrive during the gesture.
function previewSeek(event) {
  const { left, width } = seek.getBoundingClientRect()
  const fraction = Math.max(0, Math.min(1, (event.clientX - left) / width))
  scrub.target = Math.round(fraction * duration * 1000) / 1000
  position(scrub.target)
}
seek.addEventListener("pointerdown", event => {
  if (!duration || !event.isPrimary || event.button !== 0) return
  event.preventDefault()
  scrub = { pointer: event.pointerId, revision }
  seek.setPointerCapture(event.pointerId)
  previewSeek(event)
})
seek.addEventListener("pointermove", event => {
  if (scrub?.pointer === event.pointerId) previewSeek(event)
})
seek.addEventListener("pointerup", event => {
  if (scrub?.pointer !== event.pointerId) return
  previewSeek(event)
  const { target, revision: start } = scrub
  scrub = null
  if (revision === start) command("seek", target)
})
function cancelSeek(event) {
  if (scrub?.pointer === event.pointerId) scrub = null
}
seek.addEventListener("lostpointercapture", cancelSeek)
seek.addEventListener("pointercancel", cancelSeek)
// Keyboard and assistive input still use the native range.
seek.addEventListener("input", () => {
  if (!scrub) command("seek", Number(seek.value))
})

// Touch uses native vertical scrolling. Support mouse-style touchscreen
// drivers too, without treating release after a drag as track activation.
let drag
function addRow(index) {
  const item = document.createElement("li")
  const row = document.createElement("button")
  const label = document.createElement("span")
  const length = document.createElement("time")
  row.append(label, length)
  item.append(row)
  list.append(item)
  rows.push(row)
  row.addEventListener("pointerdown", event => {
    if (!event.isPrimary || event.button !== 0) return
    drag = { id: event.pointerId, y: event.clientY, top: list.scrollTop, moved: false }
    row.setPointerCapture(event.pointerId)
  })
  row.addEventListener("pointermove", event => {
    if (drag?.id !== event.pointerId || !row.hasPointerCapture(event.pointerId)) return
    const distance = drag.y - event.clientY
    if (Math.abs(distance) > 6) drag.moved = true
    if (drag.moved && event.pointerType === "mouse") list.scrollTop = drag.top + distance
  })
  row.addEventListener("click", event => {
    if (event.detail && drag?.moved) return
    command("select", index)
  })
}

function updateCatalog(data) {
  find("h2").textContent = data.collection
  find(".collection .artist").textContent = data.collectionArtist
  find("header .artist").textContent = data.artist
  const track = data.tracks[data.current]
  find("h1").textContent = data.title
  duration = track.duration
  find("#duration").textContent = duration ? time(Math.floor(duration), true) : "—:—"

  // Reuse row nodes so status updates never disturb a user's scroll or focus.
  while (rows.length > data.tracks.length) rows.pop().parentElement.remove()
  data.tracks.forEach((entry, index) => {
    if (!rows[index]) addRow(index)
    const row = rows[index]
    row.children[0].textContent = entry.title
    row.children[1].textContent = entry.duration ? time(Math.floor(entry.duration)) : "—:—"
    if (index === data.current) row.setAttribute("aria-current", "true")
    else row.removeAttribute("aria-current")
  })
  if (current !== data.current || trackToken !== data.trackToken) {
    trackToken = data.trackToken
    current = data.current
    scrub = null
    rows[current].scrollIntoView({ block: "nearest" })
  }
  updateThumb()
}

function scrollMetrics() {
  const overflow = list.scrollHeight - list.clientHeight
  const height = bar.clientHeight
  const size = Math.min(height, Math.max(32, height * list.clientHeight / (list.scrollHeight || 1)))
  return { overflow, size, travel: height - size }
}

function updateThumb() {
  const { overflow, size, travel } = scrollMetrics()
  thumb.hidden = overflow <= 0
  if (thumb.hidden) return
  const fraction = Math.max(0, Math.min(1, list.scrollTop / overflow))
  thumb.style.height = size + "px"
  thumb.style.transform = "translateY(" + fraction * travel + "px)"
}

let grabOffset
function scrollToPointer(event) {
  const { overflow, travel } = scrollMetrics()
  if (travel <= 0 || overflow <= 0) return
  const y = event.clientY - bar.getBoundingClientRect().top - grabOffset
  list.scrollTop = overflow * Math.max(0, Math.min(1, y / travel))
}
bar.addEventListener("pointerdown", event => {
  if (!event.isPrimary || event.button !== 0 || thumb.hidden) return
  const offset = event.clientY - thumb.getBoundingClientRect().top
  const { size } = scrollMetrics()
  grabOffset = offset >= 0 && offset <= size ? offset : size / 2
  bar.setPointerCapture(event.pointerId)
  scrollToPointer(event)
})
bar.addEventListener("pointermove", event => {
  if (bar.hasPointerCapture(event.pointerId)) scrollToPointer(event)
})

const art = find(".art img")
let artVersion = 0
function showCover(image) {
  const valid = image && /^data:image\/(jpeg|png);base64,/.test(image)
  art.className = valid ? "cover" : ""
  art.src = valid ? image : "assets/icons/folder.svg"
}
art.addEventListener("error", () => {
  if (art.className === "cover") showCover("")
})

iina.onMessage("state", state => {
  if (state.revision < revision) return
  if (state.artVersion > artVersion) {
    artVersion = state.artVersion
    showCover(state.image)
  }
  if (state.catalog) {
    updateCatalog(JSON.parse(decodeURIComponent(state.catalog)))
    revision = state.revision
  }
  if (state.revision !== revision) return
  if (!scrub) position(state.elapsed)
  const alt = state.paused ? "Play" : "Pause"
  if (playIcon.alt !== alt) {
    playIcon.src = state.paused ? "assets/icons/play.svg" : "assets/icons/pause.svg"
    playIcon.alt = alt
  }
  if (mute.getAttribute("aria-pressed") !== String(state.muted)) {
    mute.setAttribute("aria-pressed", String(state.muted))
    find("#mute img").src = state.muted ? "assets/icons/mute.svg" : "assets/icons/speaker.svg"
  }
})

function sync() {
  if (!document.hidden) iina.postMessage("sync", { revision, artVersion })
}
document.addEventListener("visibilitychange", sync)
sync()
setInterval(sync, 250)
list.addEventListener("scroll", updateThumb, { passive: true })
new ResizeObserver(updateThumb).observe(list)
updateThumb()
