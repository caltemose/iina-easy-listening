// Package an explicit selection of reviewed source files into an independent
// snapshot. Never install, sign, edit the working plugin or follow symlinks.
const fs = require("node:fs")
const path = require("node:path")
const { execFileSync } = require("node:child_process")
const root = path.resolve(__dirname, "..")
const assets = ["current-track", "expand", "folder", "mute", "next", "pause", "play", "previous", "speaker"]

function source(name) {
  let file = root
  for (const part of ["plugin", ...name.split("/")]) {
    file = path.join(file, part)
    if (fs.lstatSync(file).isSymbolicLink()) throw new Error("Symlink in package source")
  }
  return fs.readFileSync(file, "utf8")
}

function wrap(name) {
  return "(() => { const module = {};\n" + source("metadata/" + name + ".js") +
    "\nreturn module.exports\n})()"
}

function snapshot() {
  const manifest = JSON.parse(source("Info.json"))
  if (manifest.permissions.length || manifest.entry !== "main.js") throw new Error("Review development manifest")
  manifest.identifier += ".review"
  manifest.name += " Review"
  manifest.permissions = ["file-system"]
  const files = {
    "Info.json": JSON.stringify(manifest, null, 2) + "\n",
    "main.js": "const readPlaylistMetadata = " + wrap("access") +
      "(iina, " + wrap("flac") + ", " + wrap("mp3") + ")\n" + source("main.js")
  }
  for (const name of ["player.html", "player.js", "player.css", ...assets.map(a => "assets/icons/" + a + ".svg")]) {
    files[name] = source(name)
  }
  return files
}

function build() {
  const files = snapshot()
  const dist = path.join(root, "dist")
  if (!fs.existsSync(dist)) fs.mkdirSync(dist)
  if (!fs.lstatSync(dist).isDirectory()) throw new Error("Expected local dist directory")
  const dir = fs.mkdtempSync(path.join(dist, "review-"))
  const content = path.join(dir, "contents")
  fs.mkdirSync(path.join(content, "assets/icons"), { recursive: true })
  for (const [name, data] of Object.entries(files)) fs.writeFileSync(path.join(content, name), data)
  const archive = path.join(dir, "CustomAudio-Review.iinaplgz")
  execFileSync("/usr/bin/zip", ["-q", "-X", archive, ...Object.keys(files)], {
    cwd: content, env: { TMPDIR: dir }
  })
  console.log(archive)
}

if (require.main === module) build()
module.exports = snapshot
