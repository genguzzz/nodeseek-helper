/** 生成与原站「复制为NodeSeek格式」相同结构的 Markdown */

export interface Tab {
  id: 'basicInfo' | 'ipQuality' | 'netQuality' | 'backrouteTrace';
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

/** 原站逻辑：有 hardware_quality.log 时基本信息用它 */
export function pickLog(files: Record<string, string>, tab: Tab): string | undefined {
  if (tab.id === 'basicInfo' && files['hardware_quality.log']) return files['hardware_quality.log'];
  return files[tab.file];
}

const CLEAR = '\x1b[H\x1b[2J\x1b[3J';
/** 原站的 y()：去清屏前缀、trim、去掉孤立的 \r */
export function cleanForCode(raw: string): string {
  let s = raw.startsWith(CLEAR) ? raw.slice(CLEAR.length) : raw;
  return s.trim().replace(/\r(?!\n)/g, '').replace(/\r\n/g, '\n');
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
