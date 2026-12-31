import * as THREE from 'three';
import { LiveryConfig } from '../types/game';

const textureCache = new Map<string, THREE.CanvasTexture>();

export function getLiveryTexture(livery: LiveryConfig, baseColorOverride?: string): THREE.CanvasTexture {
  const key = `${livery.id}_${baseColorOverride ?? ''}`;
  const cached = textureCache.get(key);
  if (cached) return cached;

  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;

  const primary = livery.id === 'stock-clean' && baseColorOverride ? baseColorOverride : livery.primaryColor;
  const secondary = livery.secondaryColor;
  const accent = livery.accentColor;

  ctx.fillStyle = primary;
  ctx.fillRect(0, 0, 512, 512);

  switch (livery.pattern) {
    case 'two-tone': {
      const grad = ctx.createLinearGradient(0, 0, 512, 512);
      grad.addColorStop(0, primary);
      grad.addColorStop(0.55, primary);
      grad.addColorStop(0.56, secondary);
      grad.addColorStop(1, secondary);
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, 512, 512);
      ctx.fillStyle = accent;
      ctx.fillRect(0, 248, 512, 16);
      break;
    }
    case 'racing-stripes': {
      ctx.fillStyle = secondary;
      ctx.fillRect(204, 0, 42, 512);
      ctx.fillRect(266, 0, 42, 512);
      ctx.fillStyle = accent;
      ctx.fillRect(194, 0, 6, 512);
      ctx.fillRect(312, 0, 6, 512);
      break;
    }
    case 'tofu-panda': {
      ctx.fillStyle = primary;
      ctx.fillRect(0, 0, 512, 330);
      ctx.fillStyle = secondary;
      ctx.fillRect(0, 330, 512, 182);
      ctx.fillRect(0, 295, 512, 16);
      // Stylized side lettering motif
      ctx.fillStyle = secondary;
      ctx.font = 'bold 34px sans-serif';
      ctx.fillText('山道豆腐店', 40, 240);
      ctx.fillStyle = accent;
      ctx.fillRect(40, 255, 175, 5);
      break;
    }
    case 'cyber-grid': {
      const grad = ctx.createLinearGradient(0, 0, 0, 512);
      grad.addColorStop(0, primary);
      grad.addColorStop(1, '#020617');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, 512, 512);
      ctx.strokeStyle = secondary;
      ctx.lineWidth = 2;
      for (let i = 0; i <= 512; i += 32) {
        ctx.beginPath();
        ctx.moveTo(i, 0);
        ctx.lineTo(i, 512);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(0, i);
        ctx.lineTo(512, i);
        ctx.stroke();
      }
      ctx.strokeStyle = accent;
      ctx.lineWidth = 8;
      ctx.beginPath();
      ctx.moveTo(0, 420);
      ctx.lineTo(256, 160);
      ctx.lineTo(512, 420);
      ctx.stroke();
      break;
    }
    case 'sakura':
    case 'sakura-gold': {
      const grad = ctx.createLinearGradient(0, 0, 512, 512);
      grad.addColorStop(0, primary);
      grad.addColorStop(1, livery.pattern === 'sakura-gold' ? '#78350f' : '#312e81');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, 512, 512);
      for (let i = 0; i < 48; i++) {
        const x = (i * 97) % 512;
        const y = (i * 131) % 512;
        const r = 8 + (i % 4) * 4;
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate((i * 0.7) % Math.PI);
        ctx.fillStyle = i % 3 === 0 ? accent : secondary;
        for (let p = 0; p < 5; p++) {
          ctx.rotate((Math.PI * 2) / 5);
          ctx.beginPath();
          ctx.ellipse(r * 0.6, 0, r * 0.55, r * 0.3, 0, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }
      break;
    }
    case 'carbon': {
      ctx.fillStyle = '#18181b';
      ctx.fillRect(0, 0, 512, 512);
      for (let y = 0; y < 512; y += 16) {
        for (let x = 0; x < 512; x += 16) {
          ctx.fillStyle = (x + y) % 32 === 0 ? '#27272a' : '#09090b';
          ctx.fillRect(x, y, 8, 8);
          ctx.fillStyle = '#3f3f46';
          ctx.fillRect(x + 8, y + 8, 8, 8);
        }
      }
      ctx.fillStyle = accent;
      ctx.fillRect(248, 0, 16, 512);
      break;
    }
    case 'flame': {
      ctx.fillStyle = primary;
      ctx.fillRect(0, 0, 512, 512);
      const grad = ctx.createLinearGradient(0, 0, 0, 420);
      grad.addColorStop(0, accent);
      grad.addColorStop(0.5, secondary);
      grad.addColorStop(1, 'rgba(249,115,22,0)');
      ctx.fillStyle = grad;
      for (let i = 0; i < 8; i++) {
        ctx.beginPath();
        const cx = i * 68;
        ctx.moveTo(cx, 0);
        ctx.quadraticCurveTo(cx + 34, 240 + (i % 3) * 60, cx + 68, 0);
        ctx.fill();
      }
      break;
    }
    case 'lightning': {
      ctx.fillStyle = primary;
      ctx.fillRect(0, 0, 512, 512);
      ctx.strokeStyle = secondary;
      ctx.lineWidth = 10;
      for (let b = 0; b < 4; b++) {
        ctx.beginPath();
        let x = 60 + b * 120;
        let y = 0;
        ctx.moveTo(x, y);
        for (let s = 0; s < 6; s++) {
          x += s % 2 === 0 ? 45 : -45;
          y += 85;
          ctx.lineTo(x, y);
        }
        ctx.stroke();
      }
      break;
    }
    case 'checkered': {
      ctx.fillStyle = primary;
      ctx.fillRect(0, 0, 512, 512);
      const sq = 32;
      for (let y = 200; y < 328; y += sq) {
        for (let x = 0; x < 512; x += sq) {
          ctx.fillStyle = ((x / sq + y / sq) % 2 === 0) ? secondary : primary;
          ctx.fillRect(x, y, sq, sq);
        }
      }
      ctx.fillStyle = accent;
      ctx.fillRect(0, 192, 512, 8);
      ctx.fillRect(0, 328, 512, 8);
      break;
    }
    case 'camo': {
      const colors = [primary, secondary, '#65a30d', '#365314'];
      for (let i = 0; i < 42; i++) {
        ctx.fillStyle = colors[i % colors.length];
        ctx.beginPath();
        ctx.ellipse((i * 89) % 512, (i * 67) % 512, 48 + (i % 3) * 20, 28 + (i % 4) * 14, i, 0, Math.PI * 2);
        ctx.fill();
      }
      break;
    }
    case 'boba-tea': {
      const grad = ctx.createLinearGradient(0, 0, 0, 512);
      grad.addColorStop(0, secondary);
      grad.addColorStop(0.35, primary);
      grad.addColorStop(1, '#92400e');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, 512, 512);
      ctx.fillStyle = accent;
      for (let i = 0; i < 36; i++) {
        ctx.beginPath();
        ctx.arc((i * 73) % 490 + 10, 300 + ((i * 53) % 200), 16, 0, Math.PI * 2);
        ctx.fill();
      }
      break;
    }
    case 'road-sign': {
      ctx.fillStyle = primary;
      ctx.fillRect(0, 0, 512, 512);
      ctx.strokeStyle = secondary;
      ctx.lineWidth = 14;
      ctx.strokeRect(24, 24, 464, 464);
      ctx.fillStyle = secondary;
      ctx.font = 'bold 54px sans-serif';
      ctx.fillText('台 9 線', 155, 220);
      ctx.fillStyle = accent;
      ctx.font = 'bold 38px sans-serif';
      ctx.fillText('環島特快 ↑', 145, 300);
      break;
    }
    case 'taiwan-sticker': {
      ctx.fillStyle = primary;
      ctx.fillRect(0, 0, 512, 512);
      const tags = ['環島中', '北宜', '武嶺 3275m', '墾丁', '花蓮', '九份'];
      tags.forEach((tag, i) => {
        ctx.save();
        ctx.translate(70 + (i % 2) * 210, 90 + Math.floor(i / 2) * 140);
        ctx.rotate((i % 2 === 0 ? -1 : 1) * 0.14);
        ctx.fillStyle = i % 2 === 0 ? secondary : accent;
        ctx.fillRect(-10, -34, 180, 50);
        ctx.fillStyle = '#ffffff';
        ctx.font = 'bold 26px sans-serif';
        ctx.fillText(tag, 6, 0);
        ctx.restore();
      });
      break;
    }
    case 'taiwan-3d': {
      const grad = ctx.createLinearGradient(0, 0, 512, 512);
      grad.addColorStop(0, primary);
      grad.addColorStop(1, '#042f2e');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, 512, 512);
      // Stylized Taiwan silhouette
      ctx.fillStyle = secondary;
      ctx.beginPath();
      ctx.ellipse(256, 256, 70, 175, 0.25, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = accent;
      ctx.lineWidth = 8;
      ctx.stroke();
      break;
    }
    case 'neon-wave': {
      const grad = ctx.createLinearGradient(0, 0, 512, 512);
      grad.addColorStop(0, primary);
      grad.addColorStop(0.5, secondary);
      grad.addColorStop(1, accent);
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, 512, 512);
      ctx.strokeStyle = 'rgba(255,255,255,0.45)';
      ctx.lineWidth = 6;
      for (let i = 0; i < 10; i++) {
        ctx.beginPath();
        ctx.moveTo(0, i * 56);
        ctx.bezierCurveTo(170, i * 56 - 40, 340, i * 56 + 40, 512, i * 56);
        ctx.stroke();
      }
      break;
    }
    case 'gold-foil': {
      const grad = ctx.createLinearGradient(0, 0, 512, 512);
      grad.addColorStop(0, '#b45309');
      grad.addColorStop(0.3, '#fef08a');
      grad.addColorStop(0.6, '#f59e0b');
      grad.addColorStop(1, '#fef9c3');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, 512, 512);
      break;
    }
    case 'solid':
    default:
      break;
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  textureCache.set(key, tex);
  return tex;
}
