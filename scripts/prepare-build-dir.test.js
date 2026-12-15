const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { execFileSync } = require("node:child_process");

test("a deployed build does not inherit its parent's ES module type", () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "pty-package-"));
  try {
    fs.writeFileSync(path.join(root, "package.json"), '{"type":"module"}');
    const project = path.join(root, "project");
    for (const dir of ["scripts", "dist", "node_modules"]) {
      fs.mkdirSync(path.join(project, dir), { recursive: true });
    }
    fs.writeFileSync(path.join(project, "package.json"), "{}");
    fs.writeFileSync(path.join(project, "dist", "index.js"), 'module.exports = "CJS_OK"; console.log(module.exports);');
    const prepare = path.join(project, "scripts", "prepare-build-dir.js");
    fs.copyFileSync(path.join(__dirname, "prepare-build-dir.js"), prepare);
    execFileSync(process.execPath, [prepare]);
    const deployed = path.join(root, "deployed");
    fs.renameSync(path.join(project, "build"), deployed);
    assert.equal(execFileSync(process.execPath, [path.join(deployed, "dist", "index.js")], { encoding: "utf8" }).trim(), "CJS_OK");
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});
