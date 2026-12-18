'use strict';

const fs = require('fs');
const path = require('path');

const FIXTURES_DIR = path.resolve(__dirname, '..', 'fixtures');

function loadFixture(name) {
  const filename = name.endsWith('.json') ? name : `${name}.json`;
  const fullPath = path.join(FIXTURES_DIR, filename);
  if (!fs.existsSync(fullPath)) {
    throw new Error(`Fixture not found: ${filename} at ${fullPath}`);
  }
  const content = fs.readFileSync(fullPath, 'utf8');
  return JSON.parse(content);
}

module.exports = {
  loadFixture,
  FIXTURES_DIR
};
