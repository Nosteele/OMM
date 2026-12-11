// The sim version: a short hash of sim.js. Every league result stores the version it was played on, and
// build-match.js keeps one replay page per version (wwwroot/replays/<version>.html), so a match is always replayed
// by the exact sim that played it, even after the sim changes. Line endings are normalised so a Windows checkout
// (CRLF) gets the same version as everyone else.
'use strict';
const crypto = require('crypto'), fs = require('fs');

function simVersion(source) {
  return crypto.createHash('sha256').update(String(source).replace(/\r\n/g, '\n')).digest('hex').slice(0, 12);
}
const simVersionOf = file => simVersion(fs.readFileSync(file, 'utf8'));

module.exports = { simVersion, simVersionOf };
