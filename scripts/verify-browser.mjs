import { chromium } from 'playwright-core';
import { preview } from 'vite';
import fs from 'node:fs';
import path from 'node:path';

const CHROME_PATHS = [
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
];

function findBrowser() {
  for (const p of CHROME_PATHS) {
    if (fs.existsSync(p)) return p;
  }
  throw new Error('Neither Chrome nor Edge found on system.');
}

const outDir = path.resolve(process.cwd(), 'audit-shots');
fs.mkdirSync(outDir, { recursive: true });

const phaseTag = process.argv[2] || 'final';
const scriptMode = process.argv[3] || 'full';
const useSwiftShader = process.argv.includes('--swiftshader');

const server = await preview({
  preview: { port: 4173, strictPort: true },
});
const url = server.resolvedUrls.local[0];

const consoleErrors = [];
const pageErrors = [];

const chromeArgs = [
  '--use-gl=angle',
  ...(useSwiftShader ? ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] : []),
  '--enable-webgl',
  '--ignore-gpu-blocklist',
  '--no-sandbox',
];

const browser = await chromium.launch({
  executablePath: findBrowser(),
  headless: true,
  args: chromeArgs,
});

try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  page.on('console', (msg) => {
    if (msg.type() === 'error') {
      consoleErrors.push(msg.text());
    }
  });
  page.on('pageerror', (err) => {
    pageErrors.push(err.message);
  });

  await page.goto(`${url}?debug=1`, { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(1400);

  let combatTelemetry = null;

  if (scriptMode === 'full') {
    // 1. Hangar: switch between all 3 jets & check audio pre-click state
    const audioBeforeClick = await page.evaluate(() => window.__APEX_DEBUG_AUDIO__?.() ?? null);
    await page.screenshot({ path: path.join(outDir, `${phaseTag}-hangar-vx22.png`) });
    await page.locator('[data-jet-btn="F99"]').click();
    await page.waitForTimeout(550);
    await page.screenshot({ path: path.join(outDir, `${phaseTag}-hangar-f99.png`) });
    await page.locator('[data-jet-btn="A40"]').click();
    await page.waitForTimeout(550);
    await page.screenshot({ path: path.join(outDir, `${phaseTag}-hangar-a40.png`) });
    await page.locator('[data-jet-btn="VX22"]').click();
    await page.waitForTimeout(350);

    // 2. Launch Sortie -> test near-button mouse twitch does NOT snap-dive & AudioContext unlocked on click!
    await page.locator('[data-action="launch-sortie"]').click();
    await page.waitForTimeout(600);
    const audioAfterClick = await page.evaluate(() => window.__APEX_DEBUG_AUDIO__?.() ?? null);
    await page.mouse.move(1100, 650);
    await page.waitForTimeout(800);
    await page.screenshot({ path: path.join(outDir, `${phaseTag}-combat-chase.png`) });

    // 3. Space Vector-Drift + Shift Afterburner + Pull Up 260ms -> release KeyS before screenshot
    await page.keyboard.down('ShiftLeft');
    await page.keyboard.down('Space');
    await page.keyboard.down('KeyS');
    await page.waitForTimeout(260);
    await page.keyboard.up('KeyS');
    await page.screenshot({ path: path.join(outDir, `${phaseTag}-combat-drift.png`) });
    await page.keyboard.up('Space');

    // Pitch gently down 160ms toward horizon & fire Vulcan, Missile, Flare, Squad Orders 1 & 3
    await page.keyboard.down('KeyW');
    await page.waitForTimeout(160);
    await page.keyboard.up('KeyW');
    await page.keyboard.press('Digit1');
    await page.keyboard.press('Digit3');
    await page.keyboard.down('KeyJ');
    await page.keyboard.press('KeyK');
    await page.keyboard.press('KeyF');
    await page.waitForTimeout(350);
    await page.keyboard.up('KeyJ');
    await page.keyboard.up('ShiftLeft');
    await page.screenshot({ path: path.join(outDir, `${phaseTag}-combat-weapons.png`) });

    combatTelemetry = await page.evaluate(() => window.__APEX_TELEMETRY__ ?? null);

    // 3b. Carrier close-ups, Cloud Stealth HUD/mist, & Multi-stage Explosion VFX
    await page.evaluate(() => window.__APEX_DEBUG_SCENARIO__?.('carrier'));
    await page.waitForTimeout(100);
    await page.screenshot({ path: path.join(outDir, `${phaseTag}-carrier-closeup.png`) });

    await page.evaluate(() => window.__APEX_DEBUG_SCENARIO__?.('carrier_low'));
    await page.waitForTimeout(100);
    await page.screenshot({ path: path.join(outDir, `${phaseTag}-carrier-underside.png`) });

    await page.evaluate(() => window.__APEX_DEBUG_SCENARIO__?.('cloud_stealth'));
    await page.waitForTimeout(100);
    await page.screenshot({ path: path.join(outDir, `${phaseTag}-cloud-stealth.png`) });

    await page.evaluate(() => window.__APEX_DEBUG_SCENARIO__?.('explosion'));
    await page.waitForTimeout(55);
    await page.screenshot({ path: path.join(outDir, `${phaseTag}-explosion-vfx.png`) });

    // 4. Switch to Cockpit Camera + 1920x1080 viewport check, then Orbit Camera check
    await page.setViewportSize({ width: 1920, height: 1080 });
    await page.keyboard.press('KeyC');
    await page.waitForTimeout(550);
    await page.screenshot({ path: path.join(outDir, `${phaseTag}-cockpit-1080p.png`) });
    await page.keyboard.press('KeyC'); // ORBIT
    await page.waitForTimeout(250);
    await page.keyboard.press('KeyC'); // back to CHASE

    // 5. Pause Menu + Toggle Quality + Test Sensitivity/Master/SFX/Engine Sliders & Mute Toggle
    await page.setViewportSize({ width: 1280, height: 720 });
    await page.keyboard.press('Escape');
    await page.waitForTimeout(350);
    await page.locator('[data-pause-quality="ULTRA"]').click();
    await page.waitForTimeout(220);
    await page.locator('[data-pause-quality="PERFORMANCE"]').click();
    await page.waitForTimeout(220);
    await page.locator('[data-pause-quality="HIGH"]').click();
    await page.waitForTimeout(220);

    const setRange = async (selector, val) => {
      await page.locator(selector).evaluate((el, v) => {
        el.value = String(v);
        el.dispatchEvent(new Event('input', { bubbles: true }));
      }, val);
    };
    await setRange('[data-p="sens"]', 1.45);
    await setRange('[data-p="master"]', 0.8);
    await setRange('[data-p="sfx"]', 0.35);
    await setRange('[data-p="engine"]', 0.9);
    await page.waitForTimeout(280);
    const audioAfterSliders = await page.evaluate(() => window.__APEX_DEBUG_AUDIO__?.() ?? null);
    const pauseLabels = await page.evaluate(() => ({
      sens: document.querySelector('[data-p-val="sens"]')?.textContent,
      master: document.querySelector('[data-p-val="master"]')?.textContent,
      sfx: document.querySelector('[data-p-val="sfx"]')?.textContent,
      engine: document.querySelector('[data-p-val="engine"]')?.textContent,
    }));

    await page.locator('[data-p="muted"]').click();
    await page.waitForTimeout(250);
    const audioMuted = await page.evaluate(() => window.__APEX_DEBUG_AUDIO__?.() ?? null);
    await page.locator('[data-p="muted"]').click();
    await page.waitForTimeout(250);
    await page.screenshot({ path: path.join(outDir, `${phaseTag}-pause.png`) });

    console.log('AUDIO_CHECK:', JSON.stringify({ audioBeforeClick, audioAfterClick, audioAfterSliders, audioMuted, pauseLabels }, null, 2));

    // Validate audio & slider assertions
    if (!audioAfterClick?.initialized || audioAfterClick.state !== 'running') {
      throw new Error(`AudioContext did not initialize cleanly on user click: ${JSON.stringify(audioAfterClick)}`);
    }
    const gainsToCheck = [
      audioAfterClick.masterGain,
      audioAfterClick.sfxGain,
      audioAfterClick.engineGain,
      audioAfterSliders?.masterGain,
      audioAfterSliders?.sfxGain,
      audioAfterSliders?.engineGain,
      audioMuted?.masterGain,
    ];
    if (gainsToCheck.some((g) => typeof g !== 'number' || !Number.isFinite(g))) {
      throw new Error(`Non-finite AudioParam gain detected: ${JSON.stringify(gainsToCheck)}`);
    }
    if (pauseLabels.sens !== '1.45x' || pauseLabels.master !== '80%' || pauseLabels.sfx !== '35%' || pauseLabels.engine !== '90%') {
      throw new Error(`PauseModal slider labels did not update live: ${JSON.stringify(pauseLabels)}`);
    }
    if (Math.abs((audioAfterSliders?.sfxGain ?? 0) - 0.35) > 0.05 || Math.abs((audioAfterSliders?.engineGain ?? 0) - 0.9) > 0.05) {
      throw new Error(`Audio gains did not follow SFX/Engine sliders: ${JSON.stringify(audioAfterSliders)}`);
    }
    if ((audioMuted?.masterGain ?? 1) > 0.01) {
      throw new Error(`Mute toggle did not mute masterGain: ${JSON.stringify(audioMuted)}`);
    }

    // 6. Test Pause RESTART -> Debrief Screen -> Fly Again -> Return to Hangar
    await page.locator('[data-p-action="restart"]').click();
    await page.waitForTimeout(300);
    await page.evaluate(() => window.__APEX_DEBUG_END__?.('VANGUARD'));
    await page.waitForTimeout(450);
    await page.screenshot({ path: path.join(outDir, `${phaseTag}-debrief.png`) });

    await page.locator('[data-action="fly-again"]').click();
    await page.waitForTimeout(450);
    await page.keyboard.press('Escape');
    await page.waitForTimeout(300);
    await page.locator('[data-p-action="hangar"]').click();
    await page.waitForTimeout(400);
    await page.screenshot({ path: path.join(outDir, `${phaseTag}-return-hangar.png`) });
  } else if (scriptMode === 'swiftshader') {
    await page.locator('[data-action="launch-sortie"]').click();
    await page.waitForTimeout(900);
    await page.screenshot({ path: path.join(outDir, `${phaseTag}-chase.png`) });
    combatTelemetry = await page.evaluate(() => window.__APEX_TELEMETRY__ ?? null);
    await page.keyboard.press('KeyC');
    await page.waitForTimeout(700);
    await page.screenshot({ path: path.join(outDir, `${phaseTag}-cockpit.png`) });
  } else {
    await page.screenshot({ path: path.join(outDir, `${phaseTag}-01.png`) });
  }

  const finalTelemetry = await page.evaluate(() => window.__APEX_TELEMETRY__ ?? null);
  console.log('COMBAT_TELEMETRY:', JSON.stringify(combatTelemetry, null, 2));
  console.log('FINAL_TELEMETRY:', JSON.stringify(finalTelemetry, null, 2));
  console.log('CONSOLE_ERRORS:', JSON.stringify(consoleErrors));
  console.log('PAGE_ERRORS:', JSON.stringify(pageErrors));

  if (
    consoleErrors.length > 0 ||
    pageErrors.length > 0 ||
    (combatTelemetry?.shaderErrors ?? 0) > 0 ||
    (finalTelemetry?.shaderErrors ?? 0) > 0 ||
    (combatTelemetry?.drawCalls ?? 0) >= 120 ||
    (combatTelemetry?.simCpuMs ?? 0) >= 6.0
  ) {
    process.exitCode = 1;
  }
} finally {
  await browser.close();
  server.httpServer.close();
}
