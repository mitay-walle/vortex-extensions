const fs = require('node:fs');
const path = require('node:path');

// Shared source folders such as spore-base have no extension manifest.
const root = path.join(__dirname, '..', 'games');
const ids = fs.readdirSync(root, { withFileTypes: true })
  .filter(entry => entry.isDirectory() && ['game.yaml', 'info.json'].some(file =>
    fs.existsSync(path.join(root, entry.name, file))))
  .map(entry => entry.name);

module.exports = ids;
if (require.main === module) ids.forEach(id => console.log(id));
