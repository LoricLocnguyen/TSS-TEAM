import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: './e2e',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  workers: process.env.CI ? 1 : undefined,
  reporter: 'html',
  use: {
    baseURL: 'http://localhost:5173',
    trace: 'on-first-retry',
  },
  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'] },
    },
    // For FPS testing we need headed Chrome with GPU (force real GPU: GTX 1070 via ANGLE D3D)
    {
      name: 'chromium-headed-gpu',
      use: {
        ...devices['Desktop Chrome'],
        headless: false,
        launchOptions: {
          args: [
            '--enable-gpu',
            '--use-gl=desktop',
            '--use-angle=d3d11',          // Force ANGLE D3D11 for real GPU on Windows
            '--disable-gpu-vsync',
            '--enable-accelerated-2d-canvas',
            '--disable-webgl-vsync',
            '--ignore-gpu-blocklist',
            '--enable-gpu-rasterization',
            '--enable-zero-copy',
            '--enable-features=Vulkan',
            '--disable-features=UseSwiftShader',
            '--disable-swiftshader',       // Explicitly disable SwiftShader
            '--force-gpu-mem-available-mb=8192', // Report ample GPU memory
          ],
        },
      },
    },
  ],
  webServer: {
    command: 'npm run dev',
    url: 'http://localhost:5173',
    reuseExistingServer: !process.env.CI,
    timeout: 120000,
  },
});