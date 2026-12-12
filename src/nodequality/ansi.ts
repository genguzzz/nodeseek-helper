/** 把终端日志（只含 SGR 颜色码）解析成按列对齐的字符格子，供 Canvas 绘制 */

export interface Style {
  fg: number | string | null; // 0-255 调色板下标，或 '#rrggbb'，null 为默认前景
  bg: number | string | null;
  bold: boolean;
  italic: boolean;
  underline: boolean;
  inverse: boolean;
}

export interface Cell {
  ch: string;
  width: 1 | 2;
  style: Style;
}

export type Line = (Cell | null)[]; // 宽字符第二格为 null

const CLEAR_PREFIX = /^(\x1b\[(H|2J|3J|3;J))+/;

/** 东亚宽字符（与 xterm.js 的 unicode v6 宽度表一致的常用区段） */
export function charWidth(cp: number): 0 | 1 | 2 {
  if (cp === 0) return 0;
  if ((cp >= 0x300 && cp <= 0x36f) || (cp >= 0x200b && cp <= 0x200f) || (cp >= 0xfe00 && cp <= 0xfe0f)) return 0;
  if (
    (cp >= 0x1100 && cp <= 0x115f) ||
    (cp >= 0x2e80 && cp <= 0x303e) ||
    (cp >= 0x3041 && cp <= 0x33ff) ||
    (cp >= 0x3400 && cp <= 0x4dbf) ||
    (cp >= 0x4e00 && cp <= 0x9fff) ||
    (cp >= 0xa000 && cp <= 0xa4cf) ||
    (cp >= 0xac00 && cp <= 0xd7a3) ||
    (cp >= 0xf900 && cp <= 0xfaff) ||
    (cp >= 0xfe30 && cp <= 0xfe4f) ||
    (cp >= 0xff00 && cp <= 0xff60) ||
    (cp >= 0xffe0 && cp <= 0xffe6) ||
    (cp >= 0x1f300 && cp <= 0x1f64f) ||
    (cp >= 0x1f900 && cp <= 0x1f9ff) ||
    (cp >= 0x20000 && cp <= 0x3fffd)
  )
    return 2;
  return 1;
}

const defaultStyle = (): Style => ({ fg: null, bg: null, bold: false, italic: false, underline: false, inverse: false });

function applySgr(style: Style, params: number[]): Style {
  const s = { ...style };
  if (params.length === 0) params = [0];
  for (let i = 0; i < params.length; i++) {
    const n = params[i];
    if (n === 0) Object.assign(s, defaultStyle());
    else if (n === 1) s.bold = true;
    else if (n === 3) s.italic = true;
    else if (n === 4) s.underline = true;
    else if (n === 7) s.inverse = true;
    else if (n === 22) s.bold = false;
    else if (n === 23) s.italic = false;
    else if (n === 24) s.underline = false;
    else if (n === 27) s.inverse = false;
    else if (n >= 30 && n <= 37) s.fg = n - 30;
    else if (n >= 90 && n <= 97) s.fg = n - 90 + 8;
    else if (n === 39) s.fg = null;
    else if (n >= 40 && n <= 47) s.bg = n - 40;
    else if (n >= 100 && n <= 107) s.bg = n - 100 + 8;
    else if (n === 49) s.bg = null;
    else if (n === 38 || n === 48) {
      const key = n === 38 ? 'fg' : 'bg';
      if (params[i + 1] === 5) {
        s[key] = params[i + 2] ?? 0;
        i += 2;
      } else if (params[i + 1] === 2) {
        const [r, g, b] = [params[i + 2], params[i + 3], params[i + 4]].map((v) => (v ?? 0).toString(16).padStart(2, '0'));
        s[key] = `#${r}${g}${b}`;
        i += 4;
      }
    }
  }
  return s;
}

/** 与原站导出一致：去掉开头的清屏码并 trim */
export function cleanLog(raw: string): string {
  return raw.replace(CLEAR_PREFIX, '').trim();
}

export function parseAnsi(raw: string): Line[] {
  const text = cleanLog(raw);
  const lines: Line[] = [];
  let line: Line = [];
  let col = 0;
  let style = defaultStyle();
  const put = (cell: Cell) => {
    line[col] = cell;
    if (cell.width === 2) line[col + 1] = null;
    col += cell.width;
  };
  const re = /\x1b\[([0-9;?]*)([A-Za-z])|\x1b.|\r\n|\n|\r|\t|[\s\S]/gu;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text))) {
    const tok = m[0];
    if (m[2] !== undefined) {
      if (m[2] === 'm') style = applySgr(style, m[1] ? m[1].split(';').map((v) => parseInt(v, 10) || 0) : []);
      // 其它 CSI（光标移动等）报告里没有，忽略
    } else if (tok[0] === '\x1b') {
      // 其它转义序列，忽略
    } else if (tok === '\n' || tok === '\r\n') {
      lines.push(line);
      line = [];
      col = 0;
    } else if (tok === '\r') {
      col = 0;
    } else if (tok === '\t') {
      const next = (Math.floor(col / 8) + 1) * 8;
      while (col < next) put({ ch: ' ', width: 1, style });
    } else {
      const w = charWidth(tok.codePointAt(0)!);
      if (w === 0) continue;
      put({ ch: tok, width: w, style });
    }
  }
  lines.push(line);
  // 去掉每行尾部默认背景的空格，便于计算画布宽度
  for (const l of lines) {
    while (l.length) {
      const c = l[l.length - 1];
      if (c === undefined || (c && c.ch === ' ' && c.style.bg === null && !c.style.inverse)) l.pop();
      else break;
    }
  }
  while (lines.length && lines[lines.length - 1].length === 0) lines.pop();
  return lines;
}

export function stripAnsi(s: string): string {
  return s.replace(/\x1b\[[0-9;?]*[A-Za-z]|\x1b./g, '');
}
