import { parseAnsi, type Line, type Style } from './ansi';
import { encodePng } from './png';

/** 原站 xterm 用的 AdventureTime 主题，图片背景 rgb(29,29,30)、2 倍缩放、20px 内边距 */
const THEME = {
  foreground: '#f8dcc0',
  background: '#1d1d1e',
  ansi: [
    '#050404', '#bd0013', '#4ab118', '#e7741e', '#0f4ac6', '#665993', '#70a598', '#f8dcc0',
    '#4e7cbf', '#fc5f5a', '#9eff6e', '#efc11a', '#1997c6', '#9b5953', '#c8faf4', '#f6f5fb',
  ],
};
const FONT_FAMILY = 'Consolas, "xyBarMono", "Courier New", monospace';
const FONT_SIZE = 14;
const SCALE = 2;
const PADDING = 20;

function paletteColor(i: number): string {
  if (i < 16) return THEME.ansi[i];
  if (i < 232) {
    const n = i - 16;
    const v = [0, 95, 135, 175, 215, 255];
    const hex = (x: number) => x.toString(16).padStart(2, '0');
    return `#${hex(v[Math.floor(n / 36)])}${hex(v[Math.floor(n / 6) % 6])}${hex(v[n % 6])}`;
  }
  const g = (8 + (i - 232) * 10).toString(16).padStart(2, '0');
  return `#${g}${g}${g}`;
}

function colors(s: Style): { fg: string; bg: string | null } {
  // xterm.js 默认 drawBoldTextInBrightColors：粗体 + 基础 8 色 → 亮色
  let fgIdx = s.fg;
  if (s.bold && typeof fgIdx === 'number' && fgIdx < 8) fgIdx += 8;
  let fg = fgIdx === null ? THEME.foreground : typeof fgIdx === 'number' ? paletteColor(fgIdx) : fgIdx;
  let bg = s.bg === null ? null : typeof s.bg === 'number' ? paletteColor(s.bg) : s.bg;
  if (s.inverse) [fg, bg] = [bg ?? THEME.background, fg];
  return { fg, bg };
}

export interface RenderResult {
  canvas: HTMLCanvasElement | OffscreenCanvas;
  width: number;
  height: number;
}

export function renderLines(lines: Line[]): RenderResult {
  const fontPx = FONT_SIZE * SCALE;
  const font = (s: Style) => `${s.italic ? 'italic ' : ''}${s.bold ? 'bold ' : ''}${fontPx}px ${FONT_FAMILY}`;
  const measure = document.createElement('canvas').getContext('2d')!;
  measure.font = font({ fg: null, bg: null, bold: false, italic: false, underline: false, inverse: false });
  const cellW = Math.ceil(measure.measureText('W').width);
  const cellH = Math.ceil(fontPx * 1.2);
  const cols = Math.max(1, ...lines.map((l) => l.length));
  const pad = PADDING * SCALE;
  const width = cols * cellW + pad * 2;
  const height = lines.length * cellH + pad * 2;

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
  ctx.fillStyle = THEME.background;
  ctx.fillRect(0, 0, width, height);
  ctx.textBaseline = 'middle';

  lines.forEach((line, row) => {
    const y = pad + row * cellH;
    // 先画背景，连续同色合并成一个矩形
    let runStart = -1;
    let runColor: string | null = null;
    const flush = (end: number) => {
      if (runColor && runStart >= 0) {
        ctx.fillStyle = runColor;
        ctx.fillRect(pad + runStart * cellW, y, (end - runStart) * cellW, cellH);
      }
    };
    for (let c = 0; c <= line.length; c++) {
      const cell = line[c];
      if (cell === null) continue; // 宽字符占位
      const bg = cell ? colors(cell.style).bg : null;
      if (bg !== runColor) {
        flush(c);
        runColor = bg;
        runStart = c;
      }
    }
    flush(line.length);

    // 再画文字
    let lastFont = '';
    for (let c = 0; c < line.length; c++) {
      const cell = line[c];
      if (!cell || cell.ch === ' ') continue;
      const { fg } = colors(cell.style);
      const f = font(cell.style);
      if (f !== lastFont) {
        ctx.font = f;
        lastFont = f;
      }
      ctx.fillStyle = fg;
      const x = pad + c * cellW;
      const w = cell.width * cellW;
      const mw = ctx.measureText(cell.ch).width;
      if (mw > w) {
        // 回退字体比格子宽时水平压缩，保证列对齐
        ctx.save();
        ctx.translate(x, 0);
        ctx.scale(w / mw, 1);
        ctx.fillText(cell.ch, 0, y + cellH / 2);
        ctx.restore();
      } else {
        ctx.fillText(cell.ch, x + (w - mw) / 2, y + cellH / 2);
      }
      if (cell.style.underline) ctx.fillRect(x, y + cellH - SCALE * 2, w, SCALE);
    }
  });
  return { canvas, width, height };
}

/** 渲染并编码为 PNG（自带编码器，见 png.ts） */
export async function renderAnsiToBlob(raw: string): Promise<Blob> {
  const { canvas, width, height } = renderLines(parseAnsi(raw));
  const ctx = (canvas as HTMLCanvasElement).getContext('2d')!;
  return encodePng(ctx.getImageData(0, 0, width, height).data, width, height);
}
