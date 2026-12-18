// Package an explicit selection of reviewed source files into an independent
// snapshot. Never install, sign, edit the working plugin or follow symlinks.
const fs = require("node:fs")
const path = require("node:path")
const { execFileSync } = require("node:child_process")
const root = path.resolve(__dirname, "..")
const assets = ["current-track", "expand", "folder", "mute", "next", "pause", "play", "previous", "speaker"]

function source(name) {
  let file = root
  for (const part of name.split("/")) {
    file = path.join(file, part)
    if (fs.lstatSync(file).isSymbolicLink()) throw new Error("Symlink in package source")
  }
  return fs.readFileSync(file, "utf8")
}

function wrap(name) {
  return "(() => { const module = {};\n" + source("plugin/metadata/" + name + ".js") +
    "\nreturn module.exports\n})()"
}

function snapshot(channel = "review") {
  if (channel !== "review" && channel !== "release") throw new Error("Unknown package channel")
  const manifest = JSON.parse(source("plugin/Info.json"))
  if (manifest.permissions.length || manifest.entry !== "main.js") throw new Error("Review development manifest")
  if (!manifest.identifier.endsWith(".dev") || !manifest.name.endsWith(" Dev")) {
    throw new Error("Expected a development plugin identity")
  }
  manifest.identifier = manifest.identifier.slice(0, -4) + (channel === "review" ? ".review" : "")
  manifest.name = manifest.name.slice(0, -4) + (channel === "review" ? " Review" : "")
  manifest.permissions = ["file-system"]
  const files = {
    "LICENSE": source("LICENSE"),
    "NOTICE": "Copyright © 2026 Chad Altemose\n\n" +
      "Licensed under the GNU General Public License, version 3 only (GPL-3.0-only).\n" +
      "See LICENSE for the full terms.\n",
    "Info.json": JSON.stringify(manifest, null, 2) + "\n",
    "main.js": "const readPlaylistMetadata = " + wrap("access") +
      "(iina, " + wrap("flac") + ", " + wrap("mp3") + ")\n" + source("plugin/main.js")
  }
  for (const name of ["help.html", "player.html", "player.js", "player.css", ...assets.map(a => "assets/icons/" + a + ".svg")]) {
    files[name] = source("plugin/" + name)
  }
  return files
}

function build(channel) {
  const files = snapshot(channel)
  const dist = path.join(root, "dist")
  if (!fs.existsSync(dist)) fs.mkdirSync(dist)
  if (!fs.lstatSync(dist).isDirectory()) throw new Error("Expected local dist directory")
  const dir = fs.mkdtempSync(path.join(dist, channel + "-"))
  const content = path.join(dir, "contents")
  fs.mkdirSync(path.join(content, "assets/icons"), { recursive: true })
  for (const [name, data] of Object.entries(files)) fs.writeFileSync(path.join(content, name), data)
  const version = JSON.parse(files["Info.json"]).version
  const archive = path.join(dir, channel === "release" ? `EasyListening-${version}.iinaplgz` : "EasyListening-Review.iinaplgz")
  execFileSync("/usr/bin/zip", ["-q", "-X", archive, ...Object.keys(files)], {
    cwd: content, env: { TMPDIR: dir }
  })
  console.log(archive)
}

if (require.main === module) build(process.argv[2] ?? "review")
module.exports = snapshot
