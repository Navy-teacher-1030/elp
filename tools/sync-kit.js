/* tools/elpkit.js の内容を、ELPKit を使っている全教材に反映する。使い方: node tools/sync-kit.js */
const fs = require("fs"), path = require("path");
const ROOT = path.resolve(__dirname, "..");
const kit = fs.readFileSync(path.join(__dirname, "elpkit.js"), "utf8").trim();
const RE = /(<script id="elpkit">\n)[\s\S]*?(\n<\/script>)/;
for (const f of fs.readdirSync(ROOT).filter((f) => f.endsWith(".html"))) {
  const src = fs.readFileSync(path.join(ROOT, f), "utf8");
  const out = src.replace(RE, (_, a, b) => a + kit + b);
  if (out !== src) { fs.writeFileSync(path.join(ROOT, f), out); console.log("更新: " + f); }
}
