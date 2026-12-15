const { chromium } = require('@playwright/test');
const fs = require('fs');
const path = require('path');

async function exportStaticScene() {
  const browser = await chromium.launch({ headless: true });
  const page = await browser.newPage();

  await page.setViewportSize({ width: 1920, height: 1080 });

  const baseUrl = process.env.BASE_URL || 'http://localhost:5173';
  console.log(`Navigating to ${baseUrl}...`);
  await page.goto(baseUrl, { waitUntil: 'networkidle', timeout: 60000 });

  await page.waitForSelector('canvas', { timeout: 30000 });
  await page.waitForTimeout(5000);

  // Export the static scene geometry to GLB
  const glbBuffer = await page.evaluate(async () => {
    // Find the three.js renderer and scene
    const canvas = document.querySelector('canvas');
    if (!canvas) throw new Error('Canvas not found');

    // Access the react-three-fiber internal store
    // The scene is typically in the __r3f object on the canvas
    const r3f = canvas.__r3f;
    if (!r3f) throw new Error('r3f not found on canvas');

    const scene = r3f.scene;
    const renderer = r3f.gl;

    if (!scene) throw new Error('Scene not found');

    // Clone the scene and filter only static objects
    const staticScene = scene.clone();

    // Remove dynamic objects (agents, lights that move, etc.)
    const objectsToRemove = [];
    staticScene.traverse((obj) => {
      // Remove agents (they have specific names or are in specific groups)
      if (obj.name && (obj.name.includes('Agent') || obj.name.includes('agent'))) {
        objectsToRemove.push(obj);
      }
      // Remove animated lights
      if (obj.isPointLight || obj.isSpotLight) {
        // Keep only ambient and main directional
        if (obj.name !== 'main-directional' && obj.name !== 'ambient') {
          objectsToRemove.push(obj);
        }
      }
      // Remove reaction effects, connection lines, etc.
      if (obj.name && (obj.name.includes('Reaction') || obj.name.includes('Connection') || obj.name.includes('Line'))) {
        objectsToRemove.push(obj);
      }
    });

    objectsToRemove.forEach(obj => obj.removeFromParent());

    // Export to GLB
    const { GLTFExporter } = await import('three/examples/jsm/exporters/GLTFExporter.js');
    const exporter = new GLTFExporter();

    return new Promise((resolve, reject) => {
      exporter.parse(staticScene, (gltf) => {
        resolve(gltf);
      }, { binary: true }, (error) => {
        reject(error);
      });
    });
  });

  if (glbBuffer) {
    fs.writeFileSync('office-static.glb', Buffer.from(glbBuffer));
    console.log('Static scene exported to office-static.glb');
    console.log('Size:', glbBuffer.byteLength, 'bytes');
  } else {
    console.log('Failed to export static scene');
  }

  await browser.close();
}

exportStaticScene().catch(console.error);