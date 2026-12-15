const fs = require("fs");
const path = require("path");

const root = path.join(__dirname, "..", "node_modules", "node-pty", "prebuilds");

if (!fs.existsSync(root)) process.exit(0);

for (const platformDir of fs.readdirSync(root)) {
  const helper = path.join(root, platformDir, "spawn-helper");
  if (!fs.existsSync(helper)) continue;

  const mode = fs.statSync(helper).mode;
  fs.chmodSync(helper, mode | 0o755);
}
