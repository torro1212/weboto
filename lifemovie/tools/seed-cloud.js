// Prints the demo seed as db_write ops (JSON) for the published artifact's shared database.
// Same source as the local demo seed (js/seed.js). Usage: node tools/seed-cloud.js > seed-ops.json
const fs = require('fs'); const vm = require('vm'); const path = require('path');
const ctx = { window: {}, console, Date, Math, JSON }; ctx.window = ctx; vm.createContext(ctx);
for (const f of ['catalog.js', 'services.js', 'seed.js']) vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'js', f), 'utf8'), ctx);
const docs = ctx.LM.buildSeed();
console.log(JSON.stringify(Object.entries(docs).map(([p, data]) => ({ op: 'set', path: p, data }))));
