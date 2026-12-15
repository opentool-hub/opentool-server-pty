const fs = require("fs");
const path = require("path");

const source = path.join(__dirname, "..", "src", "opentool.json");
const target = path.join(__dirname, "..", "dist", "opentool.json");

fs.mkdirSync(path.dirname(target), { recursive: true });
fs.copyFileSync(source, target);
