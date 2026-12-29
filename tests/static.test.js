'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const game = fs.readFileSync(path.join(root, 'game.js'), 'utf8');

test('all JavaScript DOM references exist in the HTML', () => {
  const ids = new Set(Array.from(html.matchAll(/\bid="([^"]+)"/g), function (match) {
    return match[1];
  }));
  const references = Array.from(game.matchAll(/getElementById\('([^']+)'\)/g), function (match) {
    return match[1];
  });
  assert.ok(references.length > 0);
  for (const reference of references) {
    assert.ok(ids.has(reference), `Missing HTML id: ${reference}`);
  }
});

test('scripts load in dependency order', () => {
  const scripts = Array.from(html.matchAll(/<script src="([^"]+)"/g), function (match) {
    return match[1];
  });
  assert.deepEqual(scripts, ['physics.js', 'level.js', 'renderer.js', 'audio.js', 'game.js']);
});

test('all runtime assets are local and present', () => {
  const assets = Array.from(html.matchAll(/(?:src|href)="([^"]+)"/g), function (match) {
    return match[1];
  });
  for (const asset of assets) {
    assert.doesNotMatch(asset, /^https?:\/\//, `External asset: ${asset}`);
    if (!asset.startsWith('#')) {
      assert.ok(fs.existsSync(path.join(root, asset)), `Missing asset: ${asset}`);
    }
  }
});

test('Pages packages every runtime asset', () => {
  const workflow = fs.readFileSync(path.join(root, '.github/workflows/pages.yml'), 'utf8');
  const scripts = Array.from(html.matchAll(/<script src="([^"]+)"/g), function (match) {
    return match[1];
  });
  const copy = workflow.match(/cp ([^\n]+) _site\//);
  assert.ok(copy, 'Pages copy step is missing');
  const packaged = copy[1].split(/\s+/);
  for (const asset of ['index.html', 'styles.css', ...scripts]) {
    assert.ok(packaged.includes(asset), `Pages is missing ${asset}`);
  }
});
