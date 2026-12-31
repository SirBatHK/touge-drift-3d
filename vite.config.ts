import fs from 'node:fs';
import path from 'node:path';
import { defineConfig, Plugin } from 'vite';
import react from '@vitejs/plugin-react';

/**
 * Automatically scans public/models/, public/env/, and public/textures/ at dev/build time
 * and exposes `virtual:classic-assets` so missing optional GLB/HDR assets fall back cleanly
 * without spamming network 404 console errors, while instantly activating when dropped in.
 */
function classicAssetsScannerPlugin(): Plugin {
  const virtualId = 'virtual:classic-assets';
  const resolvedId = '\0' + virtualId;

  const scanAssets = (root: string) => {
    const modelsDir = path.join(root, 'public', 'models');
    const glbFiles = fs.existsSync(modelsDir)
      ? fs.readdirSync(modelsDir).filter((f) => f.toLowerCase().endsWith('.glb'))
      : [];
    const hasTrackHdr = fs.existsSync(path.join(root, 'public', 'env', 'track.hdr'));
    const hasContactShadow = fs.existsSync(path.join(root, 'public', 'textures', 'contact-shadow.png'));
    return { glbFiles, hasTrackHdr, hasContactShadow };
  };

  let projectRoot = process.cwd();

  return {
    name: 'classic-assets-scanner',
    configResolved(config) {
      projectRoot = config.root;
    },
    resolveId(id) {
      if (id === virtualId) return resolvedId;
      return null;
    },
    load(id) {
      if (id === resolvedId) {
        const manifest = scanAssets(projectRoot);
        return `export const CLASSIC_ASSETS = ${JSON.stringify(manifest)};`;
      }
      return null;
    },
  };
}

export default defineConfig({
  plugins: [react(), classicAssetsScannerPlugin()],
  base: './',
  build: {
    target: 'es2022',
    rollupOptions: {
      output: {
        manualChunks: {
          three: ['three'],
          react: ['react', 'react-dom', 'lucide-react'],
        },
      },
    },
  },
});
