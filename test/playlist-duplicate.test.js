const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const vm = require('node:vm');
const { createRequire } = require('node:module');

// 시나리오에 같은 템플릿을 여러 칸 넣으면 서버는 같은 img 를 칸마다 따로 보낸다(sort 만 다름).
// 아직 캐시에 없는 파일이면 한 번만 받고, 두 칸 모두 재생할 수 있어야 한다.
function loadPlaylistModule(userData, scenario, downloads, progress = []) {
  const filename = path.resolve(__dirname, '../src/main/playlist.js');
  const nativeRequire = createRequire(filename);
  const mocks = {
    electron: {
      app: { getPath: () => userData },
      BrowserWindow: { getAllWindows: () => [{ isDestroyed: () => false, webContents: { send: (_ch, p) => progress.push(p) } }] },
    },
    './state': { configIni: {} },
    './config': { CACHE_ROOT_NAME: 'cache', ensureDir: (dir) => fs.mkdirSync(dir, { recursive: true }) },
    './download': {
      downloadFile: (url, destPath) => new Promise((resolve) => downloads.push({ url, destPath, resolve })),
    },
    './cache-server': { startCacheServer: async () => '', cleanupCache() {}, findFirstManifest: () => null },
    './scenario-api': {
      getScenario: async () => scenario,
      getScenarioApiUrl: () => '',
      fetchNoticeList: async () => [],
      saveScenarioCache() {},
      loadScenarioCache: () => null,
    },
  };
  const module = { exports: {} };
  vm.runInNewContext(fs.readFileSync(filename, 'utf8'), {
    module, URL, process: { env: {} }, console: { warn() {}, error() {}, log() {} },
    require: (name) => mocks[name] ?? nativeRequire(name),
  }, { filename });
  return module.exports;
}

test('같은 파일이 두 칸이면 한 번만 받고, 받는 동안 다음 사이클도 다시 받지 않는다', async (t) => {
  const userData = fs.mkdtempSync(path.join(os.tmpdir(), 'admed-dup-'));
  t.after(() => fs.rmSync(userData, { recursive: true, force: true }));
  const item = (sort) => ({ id: 'f/a', title: 'A', type: 'image', url: 'http://host/templates/f/a.jpg', durationSeconds: 5, sort });
  const scenario = { playlist: [item(0), { ...item(1), id: 'f/b', url: 'http://host/templates/f/b.jpg' }, item(2)] };
  const downloads = [];
  const progress = [];
  const { preparePlaylist } = loadPlaylistModule(userData, scenario, downloads, progress);

  const first = await preparePlaylist({ allowBackground: true });
  assert.deepEqual(downloads.map((d) => path.basename(d.destPath)), ['f-a.jpg', 'f-b.jpg']);
  assert.equal(first.playlist.length, 3);
  assert.ok(first.playlist.every((p) => p.streamUrl), '받는 동안은 세 칸 모두 원격 주소로 재생한다');
  assert.equal(progress[0].total, 2, '같은 파일 두 칸은 받기 한 번으로 센다');

  // 다운로드가 끝나기 전에 다음 사이클이 돌아도 같은 경로로 다시 받지 않는다
  progress.length = 0;
  await preparePlaylist({ allowBackground: true });
  assert.equal(downloads.length, 2);
  assert.ok(progress.length > 0 && progress.every((p) => p.active), '이전 사이클 다운로드가 남아 있는 동안 스피너(active)를 끄지 않는다');

  // 받기가 끝나 파일이 생기면 다음 사이클은 두 칸 모두 로컬 파일로 재생한다
  for (const d of downloads) { fs.writeFileSync(d.destPath, 'x'); d.resolve(d.destPath); }
  await new Promise((r) => setImmediate(r));
  const third = await preparePlaylist({ allowBackground: true });
  assert.equal(downloads.length, 2);
  assert.deepEqual(Array.from(third.playlist, (p) => path.basename(new URL(p.localFile).pathname)), ['f-a.jpg', 'f-b.jpg', 'f-a.jpg']);
});
