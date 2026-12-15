const fs = require("fs");
const path = require("path");

const rootDir = path.join(__dirname, "..");
const buildDir = path.join(rootDir, "build");
const distDir = path.join(rootDir, "dist");
const sourceNodeModulesDir = path.join(rootDir, "node_modules");

fs.rmSync(buildDir, { recursive: true, force: true });
fs.mkdirSync(buildDir, { recursive: true });
// Do not inherit a destination machine's parent package.json module type.
fs.writeFileSync(path.join(buildDir, "package.json"), '{"type":"commonjs"}\n');

copyRecursive(distDir, path.join(buildDir, "dist"));
copyRecursive(sourceNodeModulesDir, path.join(buildDir, "node_modules"));

function copyRecursive(source, target) {
  const stat = fs.lstatSync(source);

  if (stat.isSymbolicLink()) {
    const resolvedSource = fs.realpathSync(source);
    copyRecursive(resolvedSource, target);
    return;
  }

  if (stat.isDirectory()) {
    fs.mkdirSync(target, { recursive: true });
    for (const entry of fs.readdirSync(source)) {
      copyRecursive(path.join(source, entry), path.join(target, entry));
    }
    return;
  }

  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.copyFileSync(source, target);
}
