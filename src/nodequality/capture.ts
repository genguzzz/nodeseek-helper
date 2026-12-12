/**
 * 复用页面自己对 /api/v1/record/<token> 的请求结果（该接口由页面签名，脚本不自行请求）。
 * 往页面世界注入一段 fetch 钩子，拿到响应后经 postMessage 交回脚本（兼容 Tampermonkey / Violentmonkey 各注入世界）。
 *
 * 合并版油猴脚本在 document-end 注入：页面要先请求 ipinfo 再请求 record，通常仍赶得上；
 * 真的错过时，requestRefetch() 让页面用它自己的路由离开再回到报告页，由页面重新发起请求。
 */
const MSG = '__nqh_record__';
const REFETCH = '__nqh_refetch__';

export interface RecordResponse {
  success: boolean;
  message?: string;
  data?: { token?: string; provider?: string; result: string };
}

function pageHook(msg: string, refetch: string) {
  const w = window as any;
  if (w[msg + 'installed']) return;
  w[msg + 'installed'] = true;
  const orig = w.fetch;
  w.fetch = function (this: unknown, ...args: any[]) {
    const p = orig.apply(this, args);
    try {
      const req = args[0];
      const url = typeof req === 'string' ? req : req instanceof URL ? req.href : req && req.url;
      const m = url && /\/api\/v1\/record\/([^/?#]+)/.exec(url);
      if (m) {
        p.then((res: Response) => res.clone().text())
          .then((body: string) => window.postMessage({ type: msg, token: decodeURIComponent(m[1]), body }, location.origin))
          .catch(() => {});
      }
    } catch {}
    return p;
  };
  window.addEventListener('message', async (e) => {
    if (e.origin !== location.origin || !e.data || e.data.type !== refetch) return;
    const router = (document.querySelector('#app') as any)?.__vue_app__?.config?.globalProperties?.$router;
    if (!router) return;
    const back = router.currentRoute.value.fullPath;
    try {
      await router.replace('/terms');
      await router.replace(back);
    } catch {}
  });
}

export function installCapture(onRecord: (token: string, rec: RecordResponse) => void): void {
  window.addEventListener('message', (e) => {
    const d = e.data;
    // 油猴沙箱里的 window 是代理对象，e.source === window 不成立，只能靠 origin + 类型判断
    if (e.origin !== location.origin || !d || d.type !== MSG) return;
    try {
      onRecord(d.token, JSON.parse(d.body));
    } catch {}
  });
  const s = document.createElement('script');
  s.textContent = `(${pageHook.toString()})(${JSON.stringify(MSG)},${JSON.stringify(REFETCH)});`;
  (document.head || document.documentElement).appendChild(s);
  s.remove();
}

/** 让页面自己重新请求报告数据 */
export function requestRefetch(): void {
  window.postMessage({ type: REFETCH }, location.origin);
}
