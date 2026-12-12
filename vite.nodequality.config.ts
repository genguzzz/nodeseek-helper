import { defineConfig } from 'vite';
import monkey from 'vite-plugin-monkey';
import fs from 'node:fs';

const pkg = JSON.parse(fs.readFileSync('package.json', 'utf8')) as { version: string };
const publishBase = process.env.NSH_PUBLISH_BASE?.replace(/\/+$/, '');
const REPO = 'https://github.com/genguzzz/nodeseek-helper';

// 独立版：只有 NodeQuality 快速复制，不含 Vue 与 NodeSeek 站内功能（合并版已包含同样的功能，二选一安装）
// document-start 注入，保证赶上页面第一次请求报告数据
export default defineConfig({
  build: { minify: 'esbuild', emptyOutDir: false },
  plugins: [
    monkey({
      entry: 'src/nodequality/standalone.ts',
      userscript: {
        name: 'NodeQuality 快速复制',
        namespace: `${REPO}/nodequality`,
        version: pkg.version,
        ...(publishBase
          ? {
              updateURL: `${publishBase}/nodequality-helper.user.js`,
              downloadURL: `${publishBase}/nodequality-helper.user.js`,
            }
          : {}),
        homepageURL: REPO,
        supportURL: `${REPO}/issues`,
        license: 'MIT',
        description: '接管 NodeQuality 报告页的「复制为NodeSeek格式」按钮：直接解析原始日志、Canvas 绘图、并行上传，秒级完成，无需先「提交」；Shift+点击复制纯文本版。已安装 NodeSeek 助手（合并版）则无需再装',
        icon: 'https://nodequality.com/favicon.ico',
        match: ['https://nodequality.com/*', 'https://www.nodequality.com/*'],
        connect: ['i.111666.best'],
        'run-at': 'document-start',
        grant: ['GM_setClipboard', 'GM_registerMenuCommand', 'GM_getValue', 'GM_setValue'],
      },
      build: { fileName: 'nodequality-helper.user.js' },
    }),
  ],
});
