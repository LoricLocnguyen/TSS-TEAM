const { chromium } = require('@playwright/test');
const fs = require('fs');
const path = require('path');

async function measureFPS() {
  // Launch in headed mode with GPU acceleration
  const browser = await chromium.launch({ 
    headless: false,
    args: ['--enable-gpu', '--use-gl=desktop', '--disable-gpu-sandbox']
  });
  const page = await browser.newPage();
  
  await page.setViewportSize({ width: 1920, height: 1080 });
  
  const baseUrl = process.env.BASE_URL || 'http://localhost:5173';
  console.log(`Navigating to ${baseUrl}...`);
  await page.goto(baseUrl, { waitUntil: 'networkidle', timeout: 60000 });
  
  await page.waitForSelector('canvas', { timeout: 30000 });
  await page.waitForTimeout(5000); // Give extra time for 3D scene to initialize
  
  const reducedMotion = await page.evaluate(() => {
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  });
  console.log(`prefers-reduced-motion: ${reducedMotion}`);
  
  const browserInfo = await page.evaluate(() => {
    return {
      userAgent: navigator.userAgent,
      gpu: navigator.gpu ? 'WebGPU available' : 'No WebGPU',
      hardwareConcurrency: navigator.hardwareConcurrency,
      deviceMemory: navigator.deviceMemory || 'unknown',
    };
  });
  console.log('Browser info:', JSON.stringify(browserInfo, null, 2));
  
  // Simulate some agent activity - login as DIRECTOR and trigger some actions
  try {
    // Wait for the scene to fully load
    await page.waitForTimeout(3000);
    
    // Try to click the login button and login as DIRECTOR
    const loginBtn = await page.$('button:has-text("🔑 Đăng nhập")');
    if (loginBtn) {
      await loginBtn.click();
      await page.waitForTimeout(500);
      const input = await page.$('input[placeholder="CLB-CONTENT"]');
      if (input) {
        await input.fill('CLB-DIRECTOR');
        await page.keyboard.press('Enter');
        await page.waitForTimeout(2000);
        console.log('Logged in as DIRECTOR');
      }
    }
  } catch (e) {
    console.log('Could not simulate login:', e.message);
  }
  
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
  
  // Take a screenshot for reference
  await page.screenshot({ path: 'fps-test-screenshot-headed.png', fullPage: true });
  console.log('\nScreenshot saved: fps-test-screenshot-headed.png');
  
  // Save results to JSON
  const results = {
    timestamp: new Date().toISOString(),
    baseUrl,
    prefersReducedMotion: reducedMotion,
    browserInfo,
    fps: fpsData,
    config: {
      durationMs,
      viewport: { width: 1920, height: 1080 },
      headless: false
    }
  };
  
  fs.writeFileSync('fps-results-headed.json', JSON.stringify(results, null, 2));
  console.log('Results saved: fps-results-headed.json');
  
  await browser.close();
  return results;
}

measureFPS().catch(console.error);
