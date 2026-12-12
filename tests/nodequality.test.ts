// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { deflateRawSync } from 'node:zlib';
import { unzip, base64ToBytes } from '../src/nodequality/unzip';
import { parseAnsi, charWidth } from '../src/nodequality/ansi';
import { HEADER_TAB, TABS, buildMarkdown, cleanForCode, missingLog, pickLog } from '../src/nodequality/format';

function makeZip(files: Record<string, string>, method: 0 | 8 = 8): Uint8Array {
  const enc = new TextEncoder();
  const locals: Buffer[] = [];
  const centrals: Buffer[] = [];
  let offset = 0;
  for (const [name, text] of Object.entries(files)) {
    const nameB = Buffer.from(enc.encode(name));
    const raw = Buffer.from(enc.encode(text));
    const data = method === 8 ? deflateRawSync(raw) : raw;
    const lh = Buffer.alloc(30);
    lh.writeUInt32LE(0x04034b50, 0);
    lh.writeUInt16LE(method, 8);
    lh.writeUInt32LE(data.length, 18);
    lh.writeUInt32LE(raw.length, 22);
    lh.writeUInt16LE(nameB.length, 26);
    locals.push(lh, nameB, data);
    const ch = Buffer.alloc(46);
    ch.writeUInt32LE(0x02014b50, 0);
    ch.writeUInt16LE(method, 10);
    ch.writeUInt32LE(data.length, 20);
    ch.writeUInt32LE(raw.length, 24);
    ch.writeUInt16LE(nameB.length, 28);
    ch.writeUInt32LE(offset, 42);
    centrals.push(ch, nameB);
    offset += 30 + nameB.length + data.length;
  }
  const cd = Buffer.concat(centrals);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(Object.keys(files).length, 8);
  end.writeUInt16LE(Object.keys(files).length, 10);
  end.writeUInt32LE(cd.length, 12);
  end.writeUInt32LE(offset, 16);
  return new Uint8Array(Buffer.concat([...locals, cd, end]));
}

describe('unzip', () => {
  it('解出 deflate 与 stored 条目（含中文）', async () => {
    const files = { 'ip_quality.log': '\x1b[36mIP质量\x1b[0m\r\n'.repeat(50), 'a.json': '{"x":1}' };
    expect(await unzip(makeZip(files, 8))).toEqual(files);
    expect(await unzip(makeZip(files, 0))).toEqual(files);
  });
  it('base64 允许换行', () => {
    expect(Array.from(base64ToBytes('AAE\nC'))).toEqual([0, 1, 2]);
  });
});

describe('parseAnsi', () => {
  it('中文占两格、颜色与粗体', () => {
    const lines = parseAnsi('\r\r\x1b[1m网络\x1b[36mA\x1b[0m b\n\rx');
    expect(lines.length).toBe(2);
    const l0 = lines[0];
    expect(l0[0]!.ch).toBe('网');
    expect(l0[0]!.width).toBe(2);
    expect(l0[1]).toBeNull();
    expect(l0[4]!.ch).toBe('A');
    expect(l0[4]!.style).toMatchObject({ bold: true, fg: 6 });
    expect(l0[6]!.style.bold).toBe(false);
    expect(lines[1][0]!.ch).toBe('x');
  });
  it('256 色与真彩色、背景色空格保留', () => {
    const [l] = parseAnsi('\x1b[38;5;196mR\x1b[48;2;1;2;3m  \x1b[0m   ');
    expect(l[0]!.style.fg).toBe(196);
    expect(l[1]!.style.bg).toBe('#010203');
    expect(l.length).toBe(3); // 尾部默认背景空格被裁掉
  });
  it('charWidth', () => {
    expect(charWidth('a'.codePointAt(0)!)).toBe(1);
    expect(charWidth('：'.codePointAt(0)!)).toBe(2);
    expect(charWidth('█'.codePointAt(0)!)).toBe(1);
  });
});

describe('format', () => {
  it('与原站结构一致', () => {
    const md = buildMarkdown(
      [
        { tab: TABS[0], kind: 'code', body: 'hello' },
        { tab: TABS[2], kind: 'image', url: 'https://i.111666.best/image/x.webp' },
      ],
      'TOKEN',
    );
    expect(md).toBe(
      ':::: tabs\n::: tab-item 💻基本信息\n```ansi\nhello\n```\n:::\n::: tab-item 🌐网络质量\n![image](https://i.111666.best/image/x.webp)\n\n:::\n::::\n\n[NodeQuality链接](https://nodequality.com/r/TOKEN)\n',
    );
  });
  it('清理日志、基本信息优先 hardware_quality', () => {
    expect(cleanForCode('\x1b[H\x1b[2J\x1b[3J\r\r a\n\rb \r\n')).toBe('a\r\nb');
    // 与原站 y() 逐字节一致（原样搬过来的实现）
    const y = (I: string): string => {
      const x = '\x1B[H\x1B[2J\x1B[3J';
      if (I.startsWith(x)) I = I.slice(x.length);
      I = I.trim();
      I = I.replace(/\r?\n/g, (T) => (T === '\n' ? '\r\n' : T));
      return I.replace(/\r(?!\n)/g, '');
    };
    for (const raw of ['\n\r\x1b[1m标题\x1b[0m\n\r  a\tb\r\n\r\n', 'x\r\ny\rz\n', '\x1b[H\x1b[2J\x1b[3J ok \n\n\r'])
      expect(cleanForCode(raw)).toBe(y(raw.trim() + '\r\n\r\n'));
    // 缺日志：和原站一样显示「未检测X」，标签页不丢
    expect(pickLog({}, TABS[2])).toBe(missingLog(TABS[2]));
    // 报告信息头（页面「全部」最上面那段）对应 zip 里的 header_info.log
    expect(HEADER_TAB.file).toBe('header_info.log');
    expect(buildMarkdown([{ tab: HEADER_TAB, kind: 'code', body: 'h' }], 't')).toContain('::: tab-item 📊报告信息\n```ansi\nh\n```\n:::\n');
    expect(cleanForCode(missingLog(TABS[1]))).toMatch(/^\x1b\[31;1m {9}未检测IP质量\x1b\[33;0m\r\n/);
    expect(pickLog({ 'basic_info.log': 'b', 'hardware_quality.log': 'h' }, TABS[0])).toBe('h');
    expect(pickLog({ 'basic_info.log': 'b' }, TABS[0])).toBe('b');
  });
});

describe('encodePng', () => {
  it('输出合法 PNG，像素与 CRC 正确', async () => {
    const { encodePng } = await import('../src/nodequality/png');
    const { inflateSync, crc32 } = await import('node:zlib');
    const w = 3, h = 2;
    const rgba = new Uint8Array(w * h * 4);
    for (let i = 0; i < w * h; i++) rgba.set([i * 10, i * 20, i * 30, 255], i * 4);
    const buf = Buffer.from(await (await encodePng(rgba, w, h)).arrayBuffer());
    expect([...buf.subarray(0, 8)]).toEqual([137, 80, 78, 71, 13, 10, 26, 10]);
    let p = 8;
    const chunks: Record<string, Buffer> = {};
    while (p < buf.length) {
      const len = buf.readUInt32BE(p);
      const type = buf.subarray(p + 4, p + 8).toString('latin1');
      const data = buf.subarray(p + 8, p + 8 + len);
      expect(buf.readUInt32BE(p + 8 + len)).toBe(crc32(buf.subarray(p + 4, p + 8 + len)));
      chunks[type] = data;
      p += 12 + len;
    }
    expect(chunks.IHDR.readUInt32BE(0)).toBe(w);
    expect(chunks.IHDR.readUInt32BE(4)).toBe(h);
    const raw = inflateSync(chunks.IDAT);
    expect(raw.length).toBe((w * 3 + 1) * h);
    expect([...raw.subarray(1, 4)]).toEqual([0, 0, 0]);
    expect([...raw.subarray(w * 3 + 2, w * 3 + 5)]).toEqual([30, 60, 90]); // 第二行第一个像素 i=3
    expect('IEND' in chunks).toBe(true);
  });
});
