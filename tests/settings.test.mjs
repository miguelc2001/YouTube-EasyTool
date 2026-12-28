import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { ROOT } from './lib/browser.mjs';
import { assert, loadSettingsModule, manifest } from './lib/util.mjs';

export default async function (t) {
  const S = loadSettingsModule();

  await t.test('normalize fills every key with its default', () => {
    const d = S.normalize(undefined);
    for (const [key, f] of Object.entries(S.SCHEMA)) assert.equal(d[key], f.def, key);
  });

  await t.test('normalize clamps numbers and rejects wrong types', () => {
    const n = S.normalize({ gridColumns: 99, metadataScale: '70', sidebarThumbnailSize: 'abc', hideShorts: 'yes' });
    assert.equal(n.gridColumns, 8);
    assert.equal(S.normalize({ gridColumns: 0 }).gridColumns, S.AUTO_COLUMNS);
    assert.equal(n.metadataScale, 70);
    assert.equal(n.sidebarThumbnailSize, 100);
    assert.equal(n.hideShorts, false);
  });

  await t.test('normalize drops unknown and retired keys', () => {
    const n = S.normalize({ savedThumbnailSize: 80, evil: '<script>' });
    assert.equal('savedThumbnailSize' in n, false);
    assert.equal('evil' in n, false);
  });

  await t.test('enum settings only accept listed values', () => {
    for (const [key, f] of Object.entries(S.SCHEMA)) {
      if (f.type !== 'enum') continue;
      assert.equal(S.normalize({ [key]: '__nope__' })[key], f.def, key);
      for (const v of f.values) assert.equal(S.normalize({ [key]: v })[key], v, key);
    }
  });

  await t.test('main-world keys exist in the schema', () => {
    for (const k of S.MAIN_WORLD_KEYS) assert.ok(k in S.SCHEMA, k);
  });

  await t.test('the page side accepts exactly the main-world keys', () => {
    const types = readFileSync(join(ROOT, 'content/main/core.js'), 'utf8').match(/const TYPES = \{([^}]*)\}/)[1];
    const listed = Object.fromEntries([...types.matchAll(/(\w+): '(\w+)'/g)].map((m) => [m[1], m[2]]));
    const wanted = Object.fromEntries(S.MAIN_WORLD_KEYS.map((k) => [k, typeof S.SCHEMA[k].def]));
    assert.deepEqual(listed, wanted);
  });

  await t.test('every file the manifest references exists', () => {
    const m = manifest();
    const files = [
      m.action.default_popup,
      ...Object.values(m.icons),
      ...m.content_scripts.flatMap((c) => c.js || []),
      ...(m.options_ui ? [m.options_ui.page] : []),
    ];
    for (const f of files) assert.ok(existsSync(join(ROOT, f)), f);
  });

  await t.test('the settings schema loads before content scripts that use it', () => {
    const isolated = manifest().content_scripts.find((c) => !c.world || c.world === 'ISOLATED');
    assert.equal(isolated.js[0], 'shared/settings.js');
    assert.equal(isolated.js[1], 'content/isolated/core.js');
    const main = manifest().content_scripts.find((c) => c.world === 'MAIN');
    assert.equal(main.js[0], 'content/main/core.js');
  });
}
