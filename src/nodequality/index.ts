import { GM_registerMenuCommand, GM_setClipboard } from '$';
import { installCapture, requestRefetch } from './capture';
import { base64ToBytes, unzip } from './unzip';
import { renderAnsiToBlob } from './render';
import { uploadImage } from './upload';
import { HEADER_TAB, TABS, buildMarkdown, cleanForCode, hasAnyLog, pickLog, type Section } from './format';
import { mountUI, setBusy, setStatus, toast, type Mode } from './ui';
import { loadSettings, saveSettings } from './settings';

/** NodeQuality 报告页：接管「复制为NodeSeek格式」按钮（合并版与独立版共用） */
export const isNodeQuality = (): boolean => /(^|\.)nodequality\.com$/.test(location.hostname);

interface Report {
  files: Record<string, string>;
  /** 数据一到就在后台预渲染好图片，点按钮时只剩上传 */
  blobs: Map<string, Promise<Blob>>;
  /** 上传结果缓存，重复点击秒出 */
  uploads: Map<string, Promise<string>>;
}

const settings = loadSettings();
const reports = new Map<string, Promise<Report>>();
const waiters = new Map<string, ((r: Promise<Report>) => void)[]>();
const IMAGE_TABS = new Set(['netQuality', 'backrouteTrace']);

function currentToken(): string | null {
  const m = /^\/r\/([^/?#]+)/.exec(location.pathname);
  return m ? decodeURIComponent(m[1]) : null;
}

function uploadsFor(report: Report): Promise<unknown> {
  return Promise.all(
    TABS.filter((t) => IMAGE_TABS.has(t.id)).map((tab) => {
      const log = pickLog(report.files, tab);
      let up = report.uploads.get(tab.id);
      if (!up) {
        up = (report.blobs.get(tab.id) ?? renderAnsiToBlob(log)).then(uploadImage);
        report.uploads.set(tab.id, up);
        up.catch(() => report.uploads.delete(tab.id)); // 失败下次重试
      }
      return up;
    }),
  );
}

function preupload(token: string) {
  const p = reports.get(token);
  if (!p) return;
  p.then((r) => {
    if (currentToken() !== token) return;
    setStatus('uploading');
    return uploadsFor(r).then(
      () => currentToken() === token && setStatus('uploaded'),
      () => currentToken() === token && setStatus('ready'),
    );
  });
}

function boot(): void {
installCapture((token, rec) => {
  if (!rec.success || !rec.data?.result) return;
  const p = (async (): Promise<Report> => {
    const files = await unzip(base64ToBytes(rec.data!.result));
    const blobs = new Map<string, Promise<Blob>>();
    // 等页面字体就绪再画，保证和原站字形一致
    await document.fonts?.ready.catch(() => {});
    for (const tab of TABS) {
      const log = pickLog(files, tab);
      if (IMAGE_TABS.has(tab.id)) blobs.set(tab.id, renderAnsiToBlob(log));
    }
    return { files, blobs, uploads: new Map() };
  })();
  reports.set(token, p);
  p.then(
    () => {
      if (currentToken() !== token) return;
      setStatus('ready');
      if (settings.preupload) preupload(token);
    },
    (e) => {
      console.error('[nodequality-helper] 解析报告失败', e);
      if (currentToken() === token) setStatus('error');
    },
  );
  waiters.get(token)?.forEach((fn) => fn(p));
  waiters.delete(token);
});
}

function waitReport(token: string, ms = 15000): Promise<Report> {
  const hit = reports.get(token);
  if (hit) return hit;
  // 合并版在 document-end 注入，偶尔会错过页面的首次请求：让页面自己再请求一次
  const kick = setTimeout(requestRefetch, 600);
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('没有捕获到报告数据，请刷新页面后再试')), ms);
    const list = waiters.get(token) ?? [];
    list.push((p) => {
      clearTimeout(timer);
      clearTimeout(kick);
      p.then(resolve, reject);
    });
    waiters.set(token, list);
  });
}

async function build(report: Report, token: string, mode: Mode): Promise<string> {
  if (mode === 'image') {
    setBusy('上传图片中…');
    await uploadsFor(report);
  }
  if (!hasAnyLog(report.files)) throw new Error('报告里没有可导出的内容');
  const sections: Section[] = [];
  // 页面上能看到的都复制：报告信息头也带上（有才加）
  const header = report.files[HEADER_TAB.file];
  if (header?.trim()) sections.push({ tab: HEADER_TAB, kind: 'code', body: cleanForCode(header) });
  for (const tab of TABS) {
    const log = pickLog(report.files, tab);
    if (mode === 'text' || !IMAGE_TABS.has(tab.id)) sections.push({ tab, kind: 'code', body: cleanForCode(log) });
    else sections.push({ tab, kind: 'image', url: await report.uploads.get(tab.id)! });
  }
  return buildMarkdown(sections, token);
}

function download(text: string) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type: 'text/plain; charset=utf-8' }));
  a.download = 'NodeQualityResult.md';
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 0);
}

async function copy(mode: Mode): Promise<void> {
  const token = currentToken();
  if (!token) return toast('当前不是报告页', true);
  const t0 = performance.now();
  setBusy('读取数据…');
  try {
    const text = await build(await waitReport(token), token, mode);
    GM_setClipboard(text, 'text');
    if (settings.download) download(text);
    const sec = ((performance.now() - t0) / 1000).toFixed(1);
    toast(`已复制 NodeSeek 格式${mode === 'text' ? '（纯文本）' : ''}，用时 ${sec}s`);
    if (mode === 'image') setStatus('uploaded');
  } catch (e) {
    console.error('[nodequality-helper]', e);
    toast('复制失败：' + (e instanceof Error ? e.message : String(e)), true);
  } finally {
    setBusy(null);
  }
}

export function startNodeQuality(): void {
  boot();
  GM_registerMenuCommand('⚡ 复制为 NodeSeek 格式（图片版）', () => copy('image'));
  GM_registerMenuCommand('⚡ 复制为 NodeSeek 格式（纯文本）', () => copy('text'));
  
  mountUI({
    isReportPage: () => !!currentToken(),
    settings,
    onSettings: (s) => {
      saveSettings(s);
      const token = currentToken();
      if (s.preupload && token) preupload(token);
    },
    onCopy: copy,
  });
}
