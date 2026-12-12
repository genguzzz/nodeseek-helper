/**
 * 转存与上传后的链接检查：
 * - 防盗链返回的占位页 / 错误页不是图片，下载阶段就报错，不会被上传；
 * - 上传接口返回成功、但新链接打不开时报错，不把坏链接存成表情。
 */
import { afterEach, describe, expect, it, vi } from 'vitest';

type Req = { url: string; headers?: Record<string, string>; onload: (r: unknown) => void };
let lastReq: Req | null = null;
let response: { status: number; blob: Blob } = { status: 200, blob: new Blob() };

vi.mock('$', async (importOriginal) => {
  const mod = await importOriginal<typeof import('../src/platform/web')>();
  return {
    ...mod,
    GM_xmlhttpRequest: (d: Req) => {
      lastReq = d;
      setTimeout(() => d.onload({ status: response.status, response: response.blob }), 0);
      return { abort() {} };
    },
  };
});

/** 只有测试里标记为「真图片」的 blob 能解码 */
const realImages = new WeakSet<Blob>();
const realImage = (): Blob => {
  const b = new Blob(['IMG...'], { type: 'image/png' });
  realImages.add(b);
  return b;
};
vi.stubGlobal('createImageBitmap', async (b: Blob) => {
  if (realImages.has(b)) return { width: 10, height: 10, close() {} };
  throw new Error('decode failed');
});

/** 图片加载：链接里带 broken 的加载失败 */
class FakeImage {
  onload: (() => void) | null = null;
  onerror: (() => void) | null = null;
  referrerPolicy = '';
  naturalWidth = 0;
  set src(v: string) {
    setTimeout(() => {
      if (v.includes('broken')) this.onerror?.();
      else {
        this.naturalWidth = 10;
        this.onload?.();
      }
    }, 0);
  }
}
vi.stubGlobal('Image', FakeImage);

afterEach(() => {
  lastReq = null;
  vi.doUnmock('../src/core/uploaders');
});

describe('下载别人的图片', () => {
  it('以论坛页面作为 Referer 下载（防盗链按帖子里的请求放行）', async () => {
    response = { status: 200, blob: realImage() };
    const { downloadImage } = await import('../src/core/uploaders');
    await downloadImage('https://other.example.com/a.png');
    expect(lastReq?.headers?.Referer).toBe(`${location.origin}/`);
  });

  it('防盗链返回的网页（即使超过 64 字节、类型伪装成图片）不是图片：报错', async () => {
    response = { status: 200, blob: new Blob(['<html>' + 'x'.repeat(500) + '</html>'], { type: 'image/png' }) };
    const { downloadImage } = await import('../src/core/uploaders');
    await expect(downloadImage('https://other.example.com/a.png')).rejects.toThrow(/防盗链/);
  });

  it('HTTP 错误：报错', async () => {
    response = { status: 403, blob: new Blob(['forbidden']) };
    const { downloadImage } = await import('../src/core/uploaders');
    await expect(downloadImage('https://other.example.com/a.png')).rejects.toThrow(/403/);
  });
});

describe('上传后的链接检查', () => {
  it('能打开的链接通过；打不开 / 不是 http 链接都报错', async () => {
    const { verifyImageUrl } = await import('../src/core/uploaders');
    await expect(verifyImageUrl('https://pic.example.com/ok.png')).resolves.toBeUndefined();
    await expect(verifyImageUrl('https://pic.example.com/broken.png')).rejects.toThrow(/打不开/);
    await expect(verifyImageUrl('/file/img/a.png')).rejects.toThrow(/不是有效链接/);
  });
});

describe('转存', () => {
  async function loadCollect(uploadedUrl: string) {
    vi.resetModules();
    const upload = vi.fn(async () => uploadedUrl);
    vi.doMock('../src/core/uploaders', async (importOriginal) => {
      const mod = await importOriginal<typeof import('../src/core/uploaders')>();
      return { ...mod, uploadFile: upload };
    });
    const collect = await import('../src/core/collect');
    const store = await import('../src/core/store');
    return { collect, store, upload };
  }
  const host = { id: 'h', name: '我的图床', provider: 'cfimgbed', values: { base: 'https://img.example.com' } };

  it('下载到的不是图片：不上传，报错', async () => {
    response = { status: 200, blob: new Blob(['<html>hotlink</html>'.repeat(10)], { type: 'text/html' }) };
    const { collect, upload } = await loadCollect('https://pic.example.com/new.png');
    await expect(collect.rehostImage('https://other.example.com/a.png', host, 'a')).rejects.toThrow(/防盗链/);
    expect(upload).not.toHaveBeenCalled();
  });

  it('上传成功但新链接打不开：报错，不记录到上传记录', async () => {
    response = { status: 200, blob: realImage() };
    const { collect, store } = await loadCollect('https://pic.example.com/broken.png');
    const before = store.settings.history.length;
    await expect(collect.rehostImage('https://other.example.com/a.png', host, 'a')).rejects.toThrow(/打不开/);
    expect(store.settings.history.length).toBe(before);
  });

  it('一切正常：返回新链接', async () => {
    response = { status: 200, blob: realImage() };
    const { collect } = await loadCollect('https://pic.example.com/new.png');
    await expect(collect.rehostImage('https://other.example.com/a.png', host, 'a')).resolves.toBe('https://pic.example.com/new.png');
  });
});

describe('按文件头识别图片类型', () => {
  it('GIF / PNG / JPEG / WebP / AVIF', async () => {
    const { sniffImageType } = await import('../src/core/uploaders');
    const bytes = (...xs: (number | string)[]): Uint8Array =>
      new Uint8Array(xs.flatMap((x) => (typeof x === 'string' ? [...x].map((c) => c.charCodeAt(0)) : [x])));
    expect(sniffImageType(bytes('GIF89a'))).toBe('image/gif');
    expect(sniffImageType(bytes(0x89, 'PNG\r\n'))).toBe('image/png');
    expect(sniffImageType(bytes(0xff, 0xd8, 0xff, 0xe0))).toBe('image/jpeg');
    expect(sniffImageType(bytes('RIFF', 0, 0, 0, 0, 'WEBPVP8 '))).toBe('image/webp');
    expect(sniffImageType(bytes(0, 0, 0, 0x1c, 'ftypavif'))).toBe('image/avif');
    expect(sniffImageType(bytes('<html>'))).toBeUndefined();
  });
});
