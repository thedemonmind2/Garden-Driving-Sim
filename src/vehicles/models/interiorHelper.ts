import * as THREE from 'three';

export function createGaugeTexture(
  title: string,
  accentColor: string,
  style: 'f1_oled' | 'car_cluster' | 'infotainment' | 'bike_pod' | 'cycle_lcd' | 'tractor_panel'
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#070b12';
  ctx.fillRect(0, 0, 256, 128);

  if (style === 'f1_oled') {
    // Shift LEDs across top
    const ledColors = ['#32D69A', '#32D69A', '#32D69A', '#FF465A', '#FF465A', '#A875FF', '#A875FF'];
    for (let i = 0; i < 7; i++) {
      ctx.fillStyle = ledColors[i];
      ctx.beginPath();
      ctx.arc(32 + i * 32, 16, 6, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.strokeStyle = accentColor;
    ctx.lineWidth = 3;
    ctx.strokeRect(8, 28, 240, 92);
    ctx.fillStyle = '#FFD34E';
    ctx.font = 'bold 46px monospace';
    ctx.textAlign = 'center';
    ctx.fillText('N', 128, 84);
    ctx.fillStyle = accentColor;
    ctx.font = 'bold 16px sans-serif';
    ctx.fillText('ERS 98%   DRS READY', 128, 108);
  } else if (style === 'car_cluster') {
    for (const cx of [66, 190]) {
      ctx.strokeStyle = accentColor;
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(cx, 66, 44, Math.PI * 0.75, Math.PI * 2.25);
      ctx.stroke();

      ctx.strokeStyle = '#FF465A';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(cx, 66);
      ctx.lineTo(cx - 24, 42);
      ctx.stroke();
    }
    ctx.fillStyle = '#F4F7FB';
    ctx.font = 'bold 14px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(title, 128, 66);
    ctx.fillStyle = '#32D69A';
    ctx.fillText('READY', 128, 86);
  } else if (style === 'infotainment') {
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(6, 6, 244, 116);
    // Mini nav route graphic
    ctx.strokeStyle = accentColor;
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(28, 98);
    ctx.quadraticCurveTo(90, 30, 140, 72);
    ctx.quadraticCurveTo(190, 105, 224, 34);
    ctx.stroke();
    ctx.fillStyle = '#F4F7FB';
    ctx.font = 'bold 15px sans-serif';
    ctx.fillText(title, 18, 26);
    ctx.fillStyle = '#32D69A';
    ctx.fillText('● CONNECTED', 18, 110);
  } else if (style === 'bike_pod') {
    ctx.strokeStyle = '#cbd5e1';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.arc(128, 64, 52, 0, Math.PI * 2);
    ctx.stroke();
    ctx.strokeStyle = accentColor;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(128, 64, 42, Math.PI * 0.8, Math.PI * 2.2);
    ctx.stroke();
    ctx.fillStyle = '#FFD34E';
    ctx.font = 'bold 18px monospace';
    ctx.textAlign = 'center';
    ctx.fillText('00042', 128, 92);
    ctx.strokeStyle = '#FF465A';
    ctx.beginPath();
    ctx.moveTo(128, 64);
    ctx.lineTo(96, 40);
    ctx.stroke();
  } else if (style === 'cycle_lcd') {
    ctx.fillStyle = '#14261c';
    ctx.fillRect(12, 12, 232, 104);
    ctx.fillStyle = '#32D69A';
    ctx.font = 'bold 34px monospace';
    ctx.textAlign = 'center';
    ctx.fillText('00.0 KM/H', 128, 62);
    ctx.font = 'bold 16px monospace';
    ctx.fillText('CAD 00  |  TRAIL', 128, 94);
  } else {
    // tractor_panel
    for (const [idx, cx] of [54, 128, 202].entries()) {
      ctx.strokeStyle = idx === 1 ? '#FFD34E' : accentColor;
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(cx, 64, 28, Math.PI * 0.75, Math.PI * 2.25);
      ctx.stroke();
      ctx.strokeStyle = '#FF465A';
      ctx.beginPath();
      ctx.moveTo(cx, 64);
      ctx.lineTo(cx - 14, 48);
      ctx.stroke();
    }
    ctx.fillStyle = '#32D69A';
    ctx.fillRect(104, 104, 16, 10);
    ctx.fillStyle = '#FF9D35';
    ctx.fillRect(136, 104, 16, 10);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
