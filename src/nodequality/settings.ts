import { GM_getValue, GM_setValue } from '$';

export interface NqSettings {
  /** 点击按钮的默认模式；Shift+点击用另一种 */
  mode: 'image' | 'text';
  /** 原站点按钮还会下载一个 NodeQualityResult.md，默认关掉 */
  download: boolean;
  /** 报告加载完就在后台把图片传好，点按钮瞬间完成（会在你点之前就把图片传到图床） */
  preupload: boolean;
}

// 预上传默认开启：上传本身要 1～3 秒，只有提前传好，点按钮才能做到 1 秒内复制完
const DEFAULTS: NqSettings = { mode: 'image', download: false, preupload: true };
const KEY = 'nq_settings_v2'; // v2：预上传改为默认开启

export function loadSettings(): NqSettings {
  return { ...DEFAULTS, ...(GM_getValue<Partial<NqSettings>>(KEY, {}) ?? {}) };
}

export function saveSettings(s: NqSettings): void {
  GM_setValue(KEY, s);
}
