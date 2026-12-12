/**
 * 1. 接管原站「复制为NodeSeek格式」按钮（页面顶部、底部各一组）：解除禁用、捕获阶段截住点击，换成快速实现。
 * 2. 右下角一个小组件：告诉用户脚本已生效、数据是否就绪，点开可改设置。
 */
import type { NqSettings as Settings } from './settings';

const LABEL = '复制为NodeSeek格式';
export type Mode = 'image' | 'text';
export type Status = 'waiting' | 'ready' | 'uploading' | 'uploaded' | 'error';

let busyText: string | null = null;

function findButtons(): HTMLButtonElement[] {
  return [...document.querySelectorAll<HTMLButtonElement>('.bench-buttons button')].filter(
    (b) => b.dataset.nqh || b.textContent?.trim() === LABEL,
  );
}

function css() {
  if (document.getElementById('nqh-style')) return;
  const s = document.createElement('style');
  s.id = 'nqh-style';
  s.textContent = `
button[data-nqh]{cursor:pointer!important;opacity:1!important;position:relative}
button[data-nqh]::after{content:'⚡';position:absolute;top:-8px;right:-6px;font-size:12px;line-height:1;filter:drop-shadow(0 0 2px #000)}
button[data-nqh][data-busy]{cursor:progress!important}
#nqh-toast{position:fixed;left:50%;top:24px;transform:translateX(-50%);z-index:100000;padding:10px 16px;border-radius:8px;background:#1f2d24;color:#e6ffef;border:1px solid #3ddc84;font-size:14px;box-shadow:0 4px 16px #0006;transition:opacity .3s;pointer-events:none}
#nqh-toast.err{background:#3a1d1d;border-color:#ff6b6b;color:#ffe3e3}
#nqh-widget{position:fixed;right:16px;bottom:16px;z-index:99999;font:13px/1.5 -apple-system,BlinkMacSystemFont,"PingFang SC",sans-serif;color:#e6ffef}
#nqh-widget .pill{display:flex;align-items:center;gap:6px;padding:6px 12px;border-radius:999px;background:#16221bcc;border:1px solid #3ddc8466;cursor:pointer;backdrop-filter:blur(6px);user-select:none}
#nqh-widget .pill:hover{border-color:#3ddc84}
#nqh-widget .dot{width:8px;height:8px;border-radius:50%;background:#888}
#nqh-widget[data-status=ready] .dot,#nqh-widget[data-status=uploaded] .dot{background:#3ddc84;box-shadow:0 0 6px #3ddc84}
#nqh-widget[data-status=uploading] .dot,#nqh-widget[data-status=waiting] .dot{background:#efc11a}
#nqh-widget[data-status=error] .dot{background:#ff6b6b}
#nqh-widget .panel{position:absolute;right:0;bottom:calc(100% + 8px);width:280px;padding:12px 14px;border-radius:10px;background:#16221bf2;border:1px solid #3ddc8466;box-shadow:0 8px 24px #0008;display:none}
#nqh-widget.open .panel{display:block}
#nqh-widget h4{margin:0 0 8px;font-size:14px;color:#9eff6e}
#nqh-widget label{display:flex;gap:8px;align-items:flex-start;margin:6px 0;cursor:pointer}
#nqh-widget label input{margin-top:3px}
#nqh-widget small{display:block;color:#9fb8a8;font-size:12px}
#nqh-widget .hint{margin-top:8px;padding-top:8px;border-top:1px solid #3ddc8433;color:#9fb8a8;font-size:12px}`;
  (document.head || document.documentElement).appendChild(s);
}

function paint(b: HTMLButtonElement) {
  const want = busyText ? '⏳ ' + busyText : LABEL;
  if (b.textContent !== want) b.textContent = want;
  if (busyText) b.dataset.busy = '1';
  else delete b.dataset.busy;
}

export function setBusy(text: string | null) {
  busyText = text;
  findButtons().forEach(paint);
}

let toastTimer = 0;
export function toast(msg: string, err = false) {
  css();
  let el = document.getElementById('nqh-toast');
  if (!el) {
    el = document.createElement('div');
    el.id = 'nqh-toast';
    document.body.appendChild(el);
  }
  el.textContent = msg;
  el.className = err ? 'err' : '';
  el.style.opacity = '1';
  clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => (el!.style.opacity = '0'), err ? 6000 : 3000);
}

const STATUS_TEXT: Record<Status, string> = {
  waiting: '等待报告数据',
  ready: '数据就绪',
  uploading: '预上传图片中',
  uploaded: '图片已就绪，点即复制',
  error: '数据解析失败',
};
let widget: HTMLElement | null = null;
let lastStatus: Status = 'waiting';

export function setStatus(s: Status) {
  lastStatus = s;
  if (!widget) return;
  widget.dataset.status = s;
  widget.querySelector('.st')!.textContent = STATUS_TEXT[s];
}

function buildWidget(settings: Settings, onChange: (s: Settings) => void): HTMLElement {
  const w = document.createElement('div');
  w.id = 'nqh-widget';
  w.innerHTML = `
<div class="panel">
  <h4>⚡ NodeQuality 快速复制</h4>
  <div>点击默认复制：</div>
  <label><input type="radio" name="nqh-mode" value="image"><span>图片版<small>网络质量 / 回程路由为图片，其余为 ansi 代码块</small></span></label>
  <label><input type="radio" name="nqh-mode" value="text"><span>纯文本版<small>全部 ansi 代码块，不传图，瞬间完成</small></span></label>
  <label><input type="checkbox" data-k="preupload"><span>预上传图片<small>报告加载完就在后台传好图片，点按钮 1 秒内复制完（默认开启）</small></span></label>
  <label><input type="checkbox" data-k="download"><span>同时下载 .md 文件<small>原按钮的行为，默认关闭</small></span></label>
  <div class="hint">Shift + 点击按钮：使用另一种模式</div>
</div>
<div class="pill" title="NodeQuality 快速复制已接管「复制为NodeSeek格式」按钮"><span class="dot"></span><span>⚡ 快速复制已启用 · <span class="st"></span></span></div>`;
  const sync = () => {
    w.querySelectorAll<HTMLInputElement>('input[name=nqh-mode]').forEach((i) => (i.checked = i.value === settings.mode));
    w.querySelectorAll<HTMLInputElement>('input[data-k]').forEach((i) => (i.checked = !!settings[i.dataset.k as 'download' | 'preupload']));
  };
  sync();
  w.addEventListener('change', (e) => {
    const i = e.target as HTMLInputElement;
    if (i.name === 'nqh-mode') settings.mode = i.value as Mode;
    else if (i.dataset.k) settings[i.dataset.k as 'download' | 'preupload'] = i.checked;
    onChange(settings);
  });
  w.querySelector('.pill')!.addEventListener('click', () => w.classList.toggle('open'));
  document.addEventListener('click', (e) => {
    if (!w.contains(e.target as Node)) w.classList.remove('open');
  });
  return w;
}

export function mountUI(opts: {
  isReportPage: () => boolean;
  settings: Settings;
  onSettings: (s: Settings) => void;
  onCopy: (mode: Mode) => void;
}) {
  // 捕获阶段先于 Vue 绑定在按钮上的 onClick，原来的慢逻辑（xterm 截图 + 串行上传 + 下载文件）不再执行
  window.addEventListener(
    'click',
    (e) => {
      const b = (e.target as Element | null)?.closest?.('button');
      if (!b || !findButtons().includes(b)) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      if (busyText) return;
      const def = opts.settings.mode;
      opts.onCopy(e.shiftKey ? (def === 'image' ? 'text' : 'image') : def);
    },
    true,
  );

  const ensure = () => {
    for (const b of findButtons()) {
      if (!b.dataset.nqh) {
        b.dataset.nqh = '1';
        b.title = '已由「NodeQuality 快速复制」接管，无需先提交；Shift+点击切换图片/纯文本';
      }
      // 未提交时原站给按钮加 disabled，禁用的按钮收不到点击
      if (b.disabled) b.disabled = false;
      paint(b);
    }
    const show = opts.isReportPage();
    if (show && !widget) {
      widget = buildWidget(opts.settings, opts.onSettings);
      document.body.appendChild(widget);
      setStatus(lastStatus);
    } else if (!show && widget) {
      widget.remove();
      widget = null;
    }
  };
  const start = () => {
    css();
    ensure();
    let queued = false;
    new MutationObserver(() => {
      if (queued) return;
      queued = true;
      queueMicrotask(() => {
        queued = false;
        ensure();
      });
    }).observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['disabled'] });
  };
  if (document.body) start();
  else document.addEventListener('DOMContentLoaded', start, { once: true });
}
