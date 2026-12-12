/** 把报告页上能看到的内容生成 NodeSeek 的 tabs Markdown（结构沿用原站「复制为NodeSeek格式」） */

export interface Tab {
  id: 'headerInfo' | 'basicInfo' | 'ipQuality' | 'netQuality' | 'backrouteTrace';
  text: string;
  emoji: string;
  file: string;
}

export const TABS: Tab[] = [
  { id: 'basicInfo', text: '基本信息', emoji: '💻', file: 'basic_info.log' },
  { id: 'ipQuality', text: 'IP质量', emoji: '🎬', file: 'ip_quality.log' },
  { id: 'netQuality', text: '网络质量', emoji: '🌐', file: 'net_quality.log' },
  { id: 'backrouteTrace', text: '回程路由', emoji: '📍', file: 'backroute_trace.log' },
];

/** 报告页「全部」最上面那段报告信息（运行命令、报告时间、脚本版本、频道、网站）；原按钮不复制它 */
export const HEADER_TAB: Tab = { id: 'headerInfo', text: '报告信息', emoji: '📊', file: 'header_info.log' };

/** 原站缺少某项日志时显示的占位画 */
const MISSING_ART = "     \\:.             .:/\r\n        \\``._________.''/ \r\n         \\             / \r\n .--.--, / .':.   .':. \\\r\n/__:  /  | '::' . '::' |\r\n   / /   |`.   ._.   .'|\r\n  / /    |.'         '.|\r\n /___-_-,|.\\  \\   /  /.|\r\n      // |''\\.;   ;,/ '|\r\n      `==|:=         =:|\r\n         `.          .'\r\n           :-._____.-:\r\n          `''       `''";

/** 原站某项没测时的内容：红字「未检测X」+ 占位画 */
export function missingLog(tab: Tab): string {
  return `\x1b[31;1m         未检测${tab.text}\x1b[33;0m\r\n` + MISSING_ART + '\r\n'.repeat(30);
}

/** 原站逻辑：有 hardware_quality.log 时基本信息用它；缺日志时用「未检测」占位，四个标签页始终都在 */
export function pickLog(files: Record<string, string>, tab: Tab): string {
  if (tab.id === 'basicInfo' && files['hardware_quality.log']) return files['hardware_quality.log'];
  return files[tab.file] ?? missingLog(tab);
}

/** 报告里是否至少有一项日志 */
export const hasAnyLog = (files: Record<string, string>): boolean =>
  TABS.some((t) => files[t.file] !== undefined) || files['hardware_quality.log'] !== undefined;

const CLEAR = '\x1b[H\x1b[2J\x1b[3J';
/** 与原站 y() 逐字节一致：去清屏前缀、trim、换行统一成 \r\n、去掉孤立的 \r */
export function cleanForCode(raw: string): string {
  const s = raw.startsWith(CLEAR) ? raw.slice(CLEAR.length) : raw;
  return s
    .trim()
    .replace(/\r?\n/g, '\r\n')
    .replace(/\r(?!\n)/g, '');
}

export type Section = { tab: Tab; kind: 'code'; body: string } | { tab: Tab; kind: 'image'; url: string };

export function buildMarkdown(sections: Section[], token: string): string {
  let md = ':::: tabs\n';
  for (const s of sections) {
    md += `::: tab-item ${s.tab.emoji}${s.tab.text}\n`;
    if (s.kind === 'code') md += '```ansi\n' + s.body + '\n```\n';
    else md += `![image](${s.url})\n\n`;
    md += ':::\n';
  }
  md += '::::\n';
  md += `\n[NodeQuality链接](https://nodequality.com/r/${token})\n`;
  return md;
}
