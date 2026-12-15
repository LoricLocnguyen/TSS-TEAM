/**
 * Chụp ảnh photo booth bằng canvas WebGL (Phần 6.2).
 * - Render lại một frame trước khi chụp để tránh ảnh đen/trắng khi buffer bị xóa.
 * - Chỉ tải PNG xuống máy người dùng. Không gửi ảnh lên server.
 * - Chỉ chụp canvas 3D, không chụp panel chat/quản trị.
 */

export function captureCafePhoto(): HTMLCanvasElement | null {
  const canvas = document.querySelector('canvas');
  if (!canvas) return null;

  const render = (window as unknown as { __clbRenderOnce?: () => void }).__clbRenderOnce;
  if (typeof render === 'function') render();

  const source = canvas as HTMLCanvasElement;
  const out = document.createElement('canvas');
  out.width = Math.max(2, Math.floor(source.width / 2));
  out.height = Math.max(2, Math.floor(source.height / 2));
  const ctx = out.getContext('2d');
  if (!ctx) return null;

  ctx.drawImage(source, 0, 0, out.width, out.height);

  // Khung viền CLB + ngày giờ
  const w = out.width;
  const h = out.height;
  ctx.strokeStyle = '#17263A';
  ctx.lineWidth = Math.max(6, w * 0.012);
  ctx.strokeRect(ctx.lineWidth / 2, ctx.lineWidth / 2, w - ctx.lineWidth, h - ctx.lineWidth);
  ctx.strokeStyle = '#57BFC0';
  ctx.lineWidth = Math.max(2, w * 0.004);
  const inner = ctx.lineWidth * 3;
  ctx.strokeRect(inner, inner, w - inner * 2, h - inner * 2);

  const barH = Math.max(28, h * 0.07);
  ctx.fillStyle = 'rgba(23,38,58,0.88)';
  ctx.fillRect(0, h - barH, w, barH);
  ctx.fillStyle = '#F4F1E8';
  ctx.font = `700 ${Math.max(13, barH * 0.38)}px Arial, sans-serif`;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText('CLB AI Agent Office', Math.max(10, w * 0.02), h - barH / 2);
  const stamp = new Date().toLocaleString('vi-VN');
  ctx.textAlign = 'right';
  ctx.font = `400 ${Math.max(11, barH * 0.3)}px Arial, sans-serif`;
  ctx.fillStyle = '#A8DCDD';
  ctx.fillText(stamp, w - Math.max(10, w * 0.02), h - barH / 2);

  return out;
}

export function isPhotoBlank(canvas: HTMLCanvasElement | null): boolean {
  if (!canvas) return true;
  const ctx = canvas.getContext('2d');
  if (!ctx) return true;
  const w = canvas.width;
  const h = canvas.height;
  const sample = ctx.getImageData(0, 0, Math.min(w, 64), Math.min(h, 64)).data;
  let sum = 0;
  let count = 0;
  for (let i = 0; i < sample.length; i += 16) {
    sum += sample[i] + sample[i + 1] + sample[i + 2];
    count += 1;
  }
  if (count === 0) return true;
  const avg = sum / count;
  // Ảnh toàn đen (0) hoặc toàn trắng (765) mới bị coi là hỏng.
  return avg < 2 || avg > 763;
}

export function downloadCafePhoto(canvas: HTMLCanvasElement): void {
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const a = document.createElement('a');
  a.href = canvas.toDataURL('image/png');
  a.download = `clb-photo-${stamp}.png`;
  a.click();
}
