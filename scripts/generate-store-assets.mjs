import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, relative } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { build, preview } from 'vite';

const root = fileURLToPath(new URL('../', import.meta.url));
const output = join(root, 'store-assets');
const pwaIcons = join(root, 'public', 'icons');
const chromePath = process.env.CHROME_PATH || [
  join(process.env.ProgramFiles || 'C:/Program Files', 'Google/Chrome/Application/chrome.exe'),
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/usr/bin/google-chrome',
  '/usr/bin/chromium',
].find(path => existsSync(path));

const palettes = {
  iris: ['#d2daff', '#879bfe', '#566cd2'],
  mint: ['#c1fff1', '#69dfbf', '#279b88'],
  violet: ['#e5caff', '#ac86f8', '#7653c2'],
  blue: ['#acf0ff', '#67c5fc', '#3c84d4'],
  gold: ['#ffe7b0', '#ecab52', '#ab5c31'],
  rose: ['#ffd8ed', '#e28abe', '#a04682'],
};

function artwork(kind) {
  const feature = kind !== 'icon';
  const emblem = '<div class="emblem">' +
    ['iris', 'mint', 'violet', 'blue'].map(color => `<i class="tile ${color}"></i>`).join('') +
    '</div>';
  const cells = {
    '2:1': 'iris', '3:1': 'iris', '3:2': 'iris',
    '1:4': 'violet', '2:4': 'violet', '2:5': 'violet',
    '4:0': 'mint', '5:0': 'mint', '5:1': 'mint', '5:2': 'mint',
    '6:3': 'blue', '6:4': 'blue', '7:4': 'blue',
    '0:12': 'blue', '1:12': 'blue', '1:13': 'blue',
    '2:14': 'mint', '3:14': 'mint', '4:14': 'mint',
    '5:11': 'rose', '6:11': 'rose', '6:12': 'rose',
    '7:14': 'gold', '8:14': 'gold', '8:13': 'gold',
  };
  const grid = Array.from({ length: 150 }, (_, index) => {
    const color = cells[`${Math.floor(index / 15)}:${index % 15}`];
    return color ? `<i class="tile ${color}"></i>` : '<i></i>';
  }).join('');
  return `<!doctype html><html lang="en"><meta charset="utf-8"><style>
    * { box-sizing: border-box; }
    html, body { margin: 0; width: 100%; height: 100%; overflow: hidden; }
    body { display: grid; place-items: center; color: #f4f6ff; font-family: system-ui, sans-serif;
      background: radial-gradient(ellipse at 47% 38%, #161c30, #0d1226 82%); }
    .emblem { width: 323px; aspect-ratio: 1; position: relative; transform: rotate(-7deg); }
    .tile { display: block; position: relative; border: 1px solid #fff5; border-radius: 21%;
      background: linear-gradient(142deg, var(--light), var(--base) 53%, var(--dark));
      box-shadow: inset 0 -5px 0 #10183c36, 0 6px 0 #070d27a8, 0 10px 16px #080b2580; }
    .tile::after { content: ""; position: absolute; inset: 8% 11% 34% 10%;
      border-top: solid 2px #fffc; border-left: solid 2px #fff6; border-radius: 20% 15% 0 15%; }
    ${Object.entries(palettes).map(([name, [light, base, dark]]) =>
      `.${name} { --light: ${light}; --base: ${base}; --dark: ${dark}; }`).join('\n')}
    .emblem .tile { position: absolute; width: 43%; height: 43%; }
    .emblem .iris   { top: 7%; left: 2%; }
    .emblem .mint   { top: 0; left: 54%; }
    .emblem .violet { top: 57%; left: 2%; }
    .emblem .blue   { top: 57%; left: 54%; }
    .feature { background: radial-gradient(ellipse at 49% 41%, #252d55, #0d1226 76%); }
    .grid { position: absolute; display: grid; grid-template-columns: repeat(15, 66px); gap: 12px;
      transform: rotate(-13deg); opacity: .66; }
    .grid i { height: 66px; border-radius: 13px; }
    .grid i:not(.tile) { border: 1px solid #a1aef325; background: #879bfe0b; }
    .shade { position: absolute; inset: 0;
      background: radial-gradient(ellipse at center, #161d38 23%, #1118325c 56%, transparent 80%); }
    main { position: relative; display: grid; justify-items: center; }
    main .emblem { width: 153px; margin-bottom: 17px; }
    h1 { margin: 0 0 12px; font-size: 80px; line-height: .95; letter-spacing: -.065em;
      font-weight: 950; text-shadow: 0 5px 15px #0b1028b3; }
    h1 span { color: #adbdff; }
    p { margin: 0; color: #dde5ff; font-size: 23px; font-weight: 600; }
    .cover .grid { transform: rotate(-13deg) scale(.72); }
    .cover main .emblem { width: 210px; margin-bottom: 25px; }
    .cover h1 { font-size: 72px; margin-bottom: 16px; }
    .cover p { font-size: 19px; }
  </style>
  <body${feature ? ` class="feature ${kind}"` : ''}>
    ${feature ? `<div class="grid">${grid}</div><div class="shade"></div>
    <main>${emblem}<h1>BLOCK<span>SPIRE</span></h1>
      <p>100% Ad-Free Block Puzzle · 100 Levels per Floor · 6 Modes</p></main>` : emblem}
  </body></html>`;
}

function sampleSave(language) {
  const scores = [18745, 15680, 13420, 11975, 10430];
  return {
    version: 2,
    settings: { language, soundEnabled: false, hapticsEnabled: false, tutorialSeen: true },
    highestUnlockedGlobalLevel: 400,
    levelStars: Object.fromEntries(Array.from({ length: 399 }, (_, index) => [index + 1, index % 5 === 0 ? 2 : 3])),
    stats: {
      classicBest: scores[0], rushBest: 12310, blitzBest: 2670, zenBest: 9720, totalGames: 438,
      totalLinesCleared: 482, totalBlocksPlaced: 8932, bestCombo: 8,
    },
    topRuns: {
      classic: scores.map((score, index) => ({
        score, bestCombo: 8 - index, lines: 64 - index * 6, date: `2026-11-${24 - index * 2}`,
      })),
    },
  };
}

async function waitFor(check, label) {
  const deadline = Date.now() + 15_000;
  while (Date.now() < deadline) {
    const value = await check();
    if (value) return value;
    await delay(60);
  }
  throw new Error(`Timed out waiting for ${label}`);
}

async function connectToChrome(url) {
  const socket = new WebSocket(url);
  await new Promise((resolve, reject) => {
    const timeout = setTimeout(() => {
      socket.close();
      reject(new Error('Timed out connecting to Chrome DevTools'));
    }, 5_000);
    socket.addEventListener('open', () => {
      clearTimeout(timeout);
      resolve();
    }, { once: true });
    socket.addEventListener('error', () => {
      clearTimeout(timeout);
      reject(new Error('Could not connect to Chrome DevTools'));
    }, { once: true });
  });

  let nextId = 0;
  const pending = new Map();
  socket.addEventListener('message', event => {
    const { id, result, error } = JSON.parse(event.data);
    pending.get(id)?.(error ? new Error(error.message) : null, result);
  });
  socket.addEventListener('close', () => {
    for (const finish of pending.values()) finish(new Error('Chrome DevTools disconnected'));
  });

  return {
    close: () => socket.close(),
    async send(method, params = {}) {
      assert.equal(socket.readyState, WebSocket.OPEN, 'Chrome DevTools disconnected');
      const id = ++nextId;
      return new Promise((resolve, reject) => {
        const timeout = setTimeout(() => finish(new Error(`Chrome timed out on ${method}`)), 15_000);
        const finish = (error, result) => {
          clearTimeout(timeout);
          pending.delete(id);
          if (error) reject(error);
          else resolve(result);
        };
        pending.set(id, finish);
        socket.send(JSON.stringify({ id, method, params }));
      });
    },
  };
}

async function evaluate(cdp, expression) {
  const { result, exceptionDetails } = await cdp.send('Runtime.evaluate', {
    expression, awaitPromise: true, returnByValue: true,
  });
  if (exceptionDetails) throw new Error(exceptionDetails.exception?.description ?? exceptionDetails.text);
  return result.value;
}

async function navigate(cdp, url, ready) {
  const { errorText } = await cdp.send('Page.navigate', { url });
  assert.ok(!errorText, errorText);
  await waitFor(async () => {
    try {
      return await evaluate(cdp, `location.href === ${JSON.stringify(url)} && document.readyState === 'complete' && (${ready})`);
    } catch (error) {
      if (error.message.includes('context') && /destroyed|find/i.test(error.message)) return false;
      throw error;
    }
  }, 'page content').catch(async error => {
    const details = await evaluate(cdp, `({
      page: location.protocol === 'data:' ? 'store graphic' : location.href,
      state: document.readyState,
      language: document.documentElement.lang,
      view: window.__BLOCKSPIRE__?.view,
    })`).catch(() => ({}));
    throw new Error(`${error.message} (${JSON.stringify(details)})`, { cause: error });
  });
}

async function viewport(cdp, width, height, deviceScaleFactor) {
  await cdp.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor, mobile: deviceScaleFactor > 1 });
}

async function encodePng(cdp, data, width, height, icon) {
  const encoded = await evaluate(cdp, `(async () => {
      const image = new Image();
      image.src = 'data:image/png;base64,${data}';
      await image.decode();
      const canvas = document.createElement('canvas');
      canvas.width = ${width};
      canvas.height = ${height};
      const ctx = canvas.getContext('2d', { alpha: ${icon} });
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
      if (${icon}) {
        const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
        for (let alpha = 3; alpha < pixels.length; alpha += 4) {
          if (pixels[alpha] !== 255) throw new Error('The store icon must be fully opaque');
        }
      }
      return canvas.toDataURL('image/png').split(',')[1];
  })()`);
  return Buffer.from(encoded, 'base64');
}

async function writePng(path, png, width, height, icon) {
  const filename = relative(root, path);
  const colorType = icon ? 6 : 2; // Play Console expects RGBA icons and RGB feature graphics and screenshots.
  assert.equal(png.subarray(0, 8).toString('hex'), '89504e470d0a1a0a', `${filename} is not a PNG`);
  assert.equal(png.readUInt32BE(16), width, `${filename} width`);
  assert.equal(png.readUInt32BE(20), height, `${filename} height`);
  assert.equal(png[24], 8, `${filename} bit depth`);
  assert.equal(png[25], colorType, `${filename} color type`);
  if (icon) assert.ok(png.length <= 1024 * 1024, 'The store icon exceeds 1024 KB');
  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, png);
  console.log(`${filename} · ${width} × ${height} px`);
}

async function capture(cdp, path, width, height, icon = false) {
  await evaluate(cdp, 'document.fonts.ready.then(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))))');
  const { data } = await cdp.send('Page.captureScreenshot', { format: 'png', fromSurface: true });
  const screenshot = Buffer.from(data, 'base64');
  assert.equal(screenshot.readUInt32BE(16), width, `${path} screenshot width`);
  assert.equal(screenshot.readUInt32BE(20), height, `${path} screenshot height`);
  const png = icon || screenshot[25] !== 2 ? await encodePng(cdp, data, width, height, icon) : screenshot;
  await writePng(path, png, width, height, icon);
  return png;
}

async function click(cdp, action, expectedView) {
  await evaluate(cdp, `(() => {
    const button = document.querySelector('[data-action="${action}"]');
    if (!button || button.disabled) throw new Error('Cannot activate ${action}');
    button.click();
  })()`);
  assert.equal(await evaluate(cdp, 'window.__BLOCKSPIRE__.view'), expectedView);
}

async function captureApp(cdp, url, language) {
  const fixture = JSON.stringify(sampleSave(language));
  await evaluate(cdp, `localStorage.setItem('blockspire_save_v2', ${JSON.stringify(fixture)})`);
  const localizedUrl = new URL('?capture=' + language, url).href;
  await navigate(cdp, localizedUrl, `window.__BLOCKSPIRE__?.view === 'home' && document.documentElement.lang === '${language}'`);

  const asset = (name) => capture(cdp, join(output, 'screenshots', language, `${name}.png`), 1080, 1920);
  const visibleCount = (selector) => evaluate(cdp, `[...document.querySelectorAll('${selector}')].filter(element => {
    const bounds = element.getBoundingClientRect();
    const view = document.querySelector('#view').getBoundingClientRect();
    return bounds.height > 0 && bounds.top >= view.top && bounds.bottom <= view.bottom;
  }).length`);
  assert.equal(await visibleCount('.mode-card'), 6, 'Expected all six modes in the home screenshot');
  await asset('01-home');

  await click(cdp, 'nav:tower', 'tower');
  assert.equal(await evaluate(cdp, 'document.querySelectorAll(".level-tile").length'), 100);
  await asset('02-tower');

  await click(cdp, 'level:400', 'game');
  assert.ok(await evaluate(cdp, `(() => {
    const { session, geometry } = window.__BLOCKSPIRE__;
    return session.level.tower.isFinale && session.level.tower.floor === 4 && session.status === 'playing' &&
      session.board.flat().some(cell => cell?.kind === 'bomb') && session.tray.every(Boolean) &&
      geometry.tray.width > 0 && geometry.tray.y + geometry.tray.height <= innerHeight;
  })()`), 'Expected the live Floor 4 boss board and all three tray pieces');
  await asset('03-gameplay');

  await click(cdp, 'pause', 'game');
  await click(cdp, 'nav:home', 'home');
  await click(cdp, 'nav:stats', 'stats');
  assert.equal(await visibleCount('.rank-card'), 1);
  assert.equal(await visibleCount('.floor-trophy'), 3);
  assert.equal(await visibleCount('.run-table tbody tr'), 5);
  await asset('04-stats');
}

assert.ok(chromePath, 'Install Chrome or set CHROME_PATH to its executable');
const profile = await mkdtemp(join(tmpdir(), 'blockspire-store-'));
let server;
let chrome;
let exited;
let cdp;
try {
  chrome = spawn(chromePath, [
    '--headless', '--disable-background-networking', '--no-first-run', '--force-color-profile=srgb',
    '--remote-debugging-port=0', `--user-data-dir=${profile}`, 'about:blank',
  ], { stdio: 'ignore', windowsHide: true });
  exited = once(chrome, 'exit').catch(() => {});
  await once(chrome, 'spawn');
  const port = await waitFor(async () => {
    assert.equal(chrome.exitCode, null, 'Headless Chrome stopped before launching DevTools');
    const info = await readFile(join(profile, 'DevToolsActivePort'), 'utf8').catch(error => {
      if (error.code === 'ENOENT') return '';
      throw error;
    });
    return Number(info.split('\n')[0]);
  }, 'Chrome DevTools');
  const targets = await fetch(`http://127.0.0.1:${port}/json/list`, { signal: AbortSignal.timeout(5_000) }).then(response => response.json());
  const tab = targets.find(target => target.type === 'page');
  assert.ok(tab?.webSocketDebuggerUrl, 'Chrome did not open a page');
  cdp = await connectToChrome(tab.webSocketDebuggerUrl);
  await cdp.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });

  await viewport(cdp, 512, 512, 1);
  const artworkUrl = kind => 'data:text/html;charset=utf-8,' + encodeURIComponent(artwork(kind));
  await navigate(cdp, artworkUrl('icon'), 'document.querySelector(".emblem") !== null');
  const icon = await capture(cdp, join(output, 'icon-512.png'), 512, 512, true);
  await writePng(join(pwaIcons, 'icon-512.png'), icon, 512, 512, true);
  for (const [filename, size] of [['icon-192.png', 192], ['apple-touch-icon.png', 180]]) {
    const png = await encodePng(cdp, icon.toString('base64'), size, size, true);
    await writePng(join(pwaIcons, filename), png, size, size, true);
  }

  for (const [filename, width, height, kind] of [
    ['feature-graphic-1024x500.png', 1024, 500, 'feature'],
    ['itch-cover-630x500.png', 630, 500, 'cover'],
  ]) {
    await viewport(cdp, width, height, 1);
    await navigate(cdp, artworkUrl(kind), 'document.querySelector(".emblem") !== null');
    await capture(cdp, join(output, filename), width, height);
  }

  await build({ root });
  server = await preview({ root, configFile: false, logLevel: 'silent', preview: { host: '127.0.0.1', port: 0 } });
  const url = `http://127.0.0.1:${server.httpServer.address().port}/`;
  // A 432 × 768 CSS-pixel phone at 2.5× keeps the full home hub visible at native 1080p.
  await viewport(cdp, 432, 768, 2.5);
  await navigate(cdp, url, "window.__BLOCKSPIRE__?.view === 'home'");
  for (const language of ['de', 'en']) await captureApp(cdp, url, language);
} finally {
  try {
    if (cdp) await cdp.send('Browser.close').catch(() => {});
  } finally {
    cdp?.close();
    if (chrome?.pid && chrome.exitCode === null && chrome.signalCode === null) {
      await Promise.race([exited, delay(2_000, undefined, { ref: false })]);
      if (chrome.exitCode === null && chrome.signalCode === null) chrome.kill();
    }
    await server?.close();
    await rm(profile, { recursive: true, force: true, maxRetries: 5 });
  }
}
