/* Test loader: load the engine modules in dependency order (node, no DOM). */
const path = require('path');
function load(...names) {
  for (const n of names) require(path.join(__dirname, '..', 'js', n));
}
module.exports = { load };
