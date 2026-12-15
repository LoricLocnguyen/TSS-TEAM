const { chromium } = require('@playwright/test');
const fs = require('fs');
const path = require('path');

async function measureFPS() {
  const browser = await chromium.launch({ headless: true });
  const page = await browser.newPage();

  // Set viewport to a standard size
  await page.setViewportSize({ width: 1920, height: 1080 });

  // Navigate to the web app (assuming dev server is running on 5173)
  const baseUrl = process.env.BASE_URL || 'http://localhost:5173';
  console.log(`Navigating to ${baseUrl}...`);
  await page.goto(baseUrl, { waitUntil: 'networkidle', timeout: 60000 });

  // Wait for canvas to be ready and scene to load
  await page.waitForSelector('canvas', { timeout: 30000 });
  await page.waitForTimeout(3000); // Give extra time for 3D scene to initialize

  // Check for prefers-reduced-motion
  const reducedMotion = await page.evaluate(() => {
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  });
  console.log(`prefers-reduced-motion: ${reducedMotion}`);

  // Get browser/system info
  const browserInfo = await page.evaluate(() => {
    return {
      userAgent: navigator.userAgent,
      gpu: navigator.gpu ? 'WebGPU available' : 'No WebGPU',
      hardwareConcurrency: navigator.hardwareConcurrency,
      deviceMemory: navigator.deviceMemory || 'unknown',
    };
  });
  console.log('Browser info:', JSON.stringify(browserInfo, null, 2));

  // Measure FPS using requestAnimationFrame over 30 seconds
  const durationMs = 30000;
  const fpsData = await page.evaluate((duration) => {
    return new Promise((resolve) => {
      const frames = [];
      let lastTime = performance.now();

      function tick(now) {
        frames.push(now);
        if (now - frames[0] < duration) {
          requestAnimationFrame(tick);
        } else {
          // Calculate FPS
          const intervals = [];
          for (let i = 1; i < frames.length; i++) {
            intervals.push(1000 / (frames[i] - frames[i-1]));
          }
          const avgFps = intervals.reduce((a, b) => a + b, 0) / intervals.length;
          const minFps = Math.min(...intervals);
          const maxFps = Math.max(...intervals);
          resolve({ avgFps, minFps, maxFps, frameCount: frames.length });
        }
      }
      requestAnimationFrame(tick);
    });
  }, durationMs);

  console.log('\n=== FPS RESULTS ===');
  console.log(`Duration: ${durationMs}ms`);
  console.log(`Frame count: ${fpsData.frameCount}`);
  console.log(`Average FPS: ${fpsData.avgFps.toFixed(2)}`);
  console.log(`Minimum FPS: ${fpsData.minFps.toFixed(2)}`);
  console.log(`Maximum FPS: ${fpsData.maxFps.toFixed(2)}`);

  // Also measure with Stats.js if available
  const statsFps = await page.evaluate(() => {
    return new Promise((resolve) => {
      // Try to find Stats.js panel or three.js renderer
      const stats = document.querySelector('.stats-fps') || document.querySelector('[id*="stats"]');
      if (stats) {
        // If Stats.js exists, read from it over a few seconds
        const values = [];
        const interval = setInterval(() => {
          const text = stats.textContent || stats.innerText;
          const match = text.match(/(\d+\.?\d*)\s*FPS/i);
          if (match) values.push(parseFloat(match[1]));
        }, 100);
        setTimeout(() => {
          clearInterval(interval);
          if (values.length > 0) {
            const avg = values.reduce((a,b) => a+b, 0) / values.length;
            const min = Math.min(...values);
            resolve({ avgFps: avg, minFps: min, source: 'stats.js' });
          } else {
            resolve(null);
          }
        }, 5000);
      } else {
        resolve(null);
      }
    });
  });

  if (statsFps) {
    console.log('\nStats.js FPS:', statsFps);
  }

  // Take a screenshot for reference
  await page.screenshot({ path: 'fps-test-screenshot.png', fullPage: true });
  console.log('\nScreenshot saved: fps-test-screenshot.png');

  // Save results to JSON
  const results = {
    timestamp: new Date().toISOString(),
    baseUrl,
    prefersReducedMotion: reducedMotion,
    browserInfo,
    fps: fpsData,
    statsFps,
    config: {
      durationMs,
      viewport: { width: 1920, height: 1080 }
    }
  };

  fs.writeFileSync('fps-results.json', JSON.stringify(results, null, 2));
  console.log('Results saved: fps-results.json');

  await browser.close();
  return results;
}

measureFPS().catch(console.error);