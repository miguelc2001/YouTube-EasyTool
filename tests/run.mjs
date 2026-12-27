// Test runner. Usage:
//   node tests/run.mjs              all suites (live ones need internet)
//   node tests/run.mjs titles       only suites whose file name contains "titles"
//   node tests/run.mjs --offline    skip tests that load youtube.com
//
// Live tests drive real YouTube in headless Edge/Chrome with the extension
// loaded, as a logged-out pt-PT visitor (YouTube translates and dubs for that
// locale). EASYTOOL_PROFILE=<dir> reuses a browser profile, to test
// account-language translation while signed in. Only use a profile made for
// this, signed into a separate test account, never your own: other programs on
// this computer can control the test browser while it runs.

import { readdirSync, rmSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { Browser } from './lib/browser.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const offline = args.includes('--offline');
const filters = args.filter((a) => !a.startsWith('--'));

const files = readdirSync(HERE)
  .filter((f) => f.endsWith('.test.mjs'))
  .filter((f) => !filters.length || filters.some((x) => f.includes(x)))
  .sort();

// Profiles left by an interrupted run.
rmSync(join(HERE, '.profiles'), { recursive: true, force: true });

let passed = 0, failed = 0, skipped = 0;
const failures = [];

class Suite {
  constructor(name) {
    this.name = name;
    this._browsers = [];
  }

  async browser(opts = {}) {
    const key = JSON.stringify(opts);
    let entry = this._browsers.find((b) => b.key === key);
    if (!entry) {
      entry = { key, b: await Browser.launch({ profile: this.name.replace(/\W+/g, '-') + this._browsers.length, ...opts }) };
      this._browsers.push(entry);
    }
    return entry.b;
  }

  async test(name, fn, { live = false, retries = live ? 1 : 0 } = {}) {
    if (live && offline) {
      skipped++;
      console.log(`  - ${name} (skipped: offline)`);
      return;
    }
    for (let attempt = 0; ; attempt++) {
      const start = Date.now();
      try {
        await fn();
        passed++;
        console.log(`  ✓ ${name} (${((Date.now() - start) / 1000).toFixed(1)}s)${attempt ? ' [retried]' : ''}`);
        return;
      } catch (e) {
        if (attempt < retries) {
          console.log(`  … ${name} failed, retrying: ${e.message.split('\n')[0]}`);
          continue;
        }
        failed++;
        failures.push({ suite: this.name, name, error: e });
        console.log(`  ✗ ${name}\n      ${e.message.split('\n').join('\n      ')}`);
        return;
      }
    }
  }

  async close() {
    for (const { b } of this._browsers) await b.close();
  }
}

for (const file of files) {
  console.log(`\n${file}`);
  const suite = new Suite(file.replace('.test.mjs', ''));
  try {
    const mod = await import(pathToFileURL(join(HERE, file)).href);
    await mod.default(suite);
  } catch (e) {
    failed++;
    failures.push({ suite: suite.name, name: '(suite crashed)', error: e });
    console.log(`  ✗ suite crashed: ${e.stack}`);
  } finally {
    await suite.close();
  }
}

console.log(`\n${passed} passed, ${failed} failed, ${skipped} skipped`);
if (failures.length) {
  console.log('\nFailures:');
  failures.forEach((f) => console.log(`  ${f.suite} › ${f.name}: ${f.error.message.split('\n')[0]}`));
}
process.exit(failed ? 1 : 0);
