/**
 * 哪些图片显示「收藏为表情」按钮。
 *
 * 只给帖子页里主楼和评论正文中的图片：
 * - 页面：只在帖子页（/post-<id>-<page>）；个人主页、设置、通知等页面不出现
 * - 位置：主楼 / 评论的正文 `.content-item > article.post-content`。个人主页的 readme 也用
 *   `.post-content` 类名（`div.readme.post-content`），所以不能只看这个类名
 * - 排除：编辑器与插件自身界面、签名、头像
 * - 排除被链接包住的图片（徽章、链接按钮）；链接指向图片本身（点开看原图）的除外
 * - 尺寸：显示尺寸小于 24px 的图标不要；超大或超长的截图、照片（任一边超过 2048px，或长宽比超过 4:1）不要
 */

const POST_PATH_RE = /^\/post-\d+(-\d+)?\/?$/;
const MIN_SIZE = 24;
const MAX_NATURAL = 2048;
const MAX_RATIO = 4;
const IMAGE_URL_RE = /\.(png|jpe?g|gif|webp|avif|bmp)(\?|#|$)/i;

export function isPostPage(path = location.pathname): boolean {
  return POST_PATH_RE.test(path);
}

/** 图片外层链接是否只是「打开这张图」 */
function linksToImage(a: HTMLAnchorElement, img: HTMLImageElement): boolean {
  const href = a.href;
  if (!href) return true;
  const src = img.currentSrc || img.src;
  return href === src || IMAGE_URL_RE.test(new URL(href, location.href).pathname);
}

export function isCollectTarget(img: HTMLImageElement, path = location.pathname): boolean {
  if (!isPostPage(path)) return false;
  const body = img.closest('article.post-content');
  if (!body || !body.parentElement?.classList.contains('content-item')) return false;
  if (img.closest('.md-editor, .nsh-scope, .signature, .readme') || img.matches('[class*="avatar"]')) return false;
  const a = img.closest('a');
  if (a && body.contains(a) && !linksToImage(a, img)) return false;
  if (img.width < MIN_SIZE || img.height < MIN_SIZE) return false;
  const w = img.naturalWidth;
  const h = img.naturalHeight;
  if (w && h && (Math.max(w, h) > MAX_NATURAL || Math.max(w, h) / Math.min(w, h) > MAX_RATIO)) return false;
  return true;
}
