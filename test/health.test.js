const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

test('public entry point exists', () => {
  assert.ok(fs.existsSync(path.join(__dirname, '..', 'public', 'index.html')));
});

test('heymate brand is present', () => {
  const html = fs.readFileSync(path.join(__dirname, '..', 'public', 'index.html'), 'utf8');
  assert.match(html, /heymate/i);
  assert.match(html, /Find a stranger/i);
});

test('brand icons and link preview image are published with the site', () => {
  const publicDir = path.join(__dirname, '..', 'public');
  const html = fs.readFileSync(path.join(publicDir, 'index.html'), 'utf8');
  assert.match(html, /rel="icon"[^>]+href="favicon\.svg"/);
  assert.match(html, /property="og:image" content="https:\/\/bkiran27\.github\.io\/Heymate\/og-image\.png"/);
  for (const asset of ['favicon.svg', 'og-image.png', 'apple-touch-icon.png']) {
    assert.ok(fs.existsSync(path.join(publicDir, asset)), `${asset} should exist`);
  }
});

test('production build script is available', () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'package.json'), 'utf8'));
  assert.equal(pkg.scripts.build, 'node scripts/build.js');
});
