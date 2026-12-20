import { afterEach, describe, expect, it } from 'vitest';
import { isCollectTarget, isPostPage } from '../src/core/collect-target';

const POST = '/post-1143511-1';

/** jsdom 没有布局：手动给图片尺寸 */
function img(html: string, size = { w: 90, h: 78, nw: 90, nh: 78 }): HTMLImageElement {
  document.body.innerHTML = html;
  const el = document.querySelector<HTMLImageElement>('img#t')!;
  Object.defineProperty(el, 'width', { value: size.w });
  Object.defineProperty(el, 'height', { value: size.h });
  Object.defineProperty(el, 'naturalWidth', { value: size.nw });
  Object.defineProperty(el, 'naturalHeight', { value: size.nh });
  return el;
}

const inPost = (inner: string): string =>
  `<div class="nsk-post"><div class="content-item"><article class="post-content"><p>${inner}</p></article></div></div>`;
const inComment = (inner: string): string =>
  `<ul class="comments"><li class="content-item"><article class="post-content"><p>${inner}</p></article><div class="signature"><p>${inner.replace('id="t"', '')}</p></div></li></ul>`;

afterEach(() => (document.body.innerHTML = ''));

describe('收藏为表情：目标图片', () => {
  it('只在帖子页', () => {
    expect(isPostPage('/post-1-1')).toBe(true);
    expect(isPostPage('/post-1143511-3')).toBe(true);
    expect(isPostPage('/space/67614')).toBe(false);
    expect(isPostPage('/setting')).toBe(false);
    expect(isPostPage('/')).toBe(false);
  });

  it('主楼与评论正文里的表情、普通图片', () => {
    expect(isCollectTarget(img(inPost('<img id="t" src="/static/image/sticker/ac/03.png">')), POST)).toBe(true);
    expect(isCollectTarget(img(inComment('<img id="t" src="https://cdn.nodeimage.com/i/x.gif">')), POST)).toBe(true);
    const shot = { w: 688, h: 387, nw: 1280, nh: 720 };
    expect(isCollectTarget(img(inPost('<img id="t" src="https://cdn.nodeimage.com/i/a">'), shot), POST)).toBe(true);
  });

  it('个人主页 readme（同样带 .post-content）不出现', () => {
    const readme = '<div class="selector"><div class="readme post-content"><div><p><a href="https://x.com"><img id="t" src="https://img.example/badge.svg"></a></p></div></div></div>';
    expect(isCollectTarget(img(readme), '/space/67614')).toBe(false);
    expect(isCollectTarget(img(readme), POST)).toBe(false);
  });

  it('被链接包住的徽章不出现；链接指向图片本身的照常', () => {
    expect(isCollectTarget(img(inPost('<a href="https://example.com/shop"><img id="t" src="https://img.example/b.png"></a>')), POST)).toBe(false);
    expect(isCollectTarget(img(inPost('<a href="https://img.example/b.png"><img id="t" src="https://img.example/b.png"></a>')), POST)).toBe(true);
    expect(isCollectTarget(img(inPost('<a href="https://img.example/full.jpg?x=1"><img id="t" src="https://img.example/thumb.jpg"></a>')), POST)).toBe(true);
  });

  it('签名、头像、编辑器、帖子外的图片不出现', () => {
    document.body.innerHTML = inComment('<img id="t" src="/s.png">');
    const sig = document.querySelector<HTMLImageElement>('.signature img')!;
    Object.defineProperty(sig, 'width', { value: 60 });
    Object.defineProperty(sig, 'height', { value: 60 });
    expect(isCollectTarget(sig, POST)).toBe(false);
    expect(isCollectTarget(img('<div class="content-item"><img id="t" class="avatar-normal" src="/avatar/1.png"></div>'), POST)).toBe(false);
    expect(isCollectTarget(img(inPost('<img id="t" class="avatar-normal" src="/avatar/1.png">')), POST)).toBe(false);
    expect(isCollectTarget(img('<div class="md-editor"><div class="content-item"><article class="post-content"><img id="t" src="/a.png"></article></div></div>'), POST)).toBe(false);
  });

  it('过小的图标、超大或超长的图不出现', () => {
    expect(isCollectTarget(img(inPost('<img id="t" src="/i.png">'), { w: 16, h: 16, nw: 16, nh: 16 }), POST)).toBe(false);
    expect(isCollectTarget(img(inPost('<img id="t" src="/i.png">'), { w: 688, h: 516, nw: 4032, nh: 3024 }), POST)).toBe(false);
    expect(isCollectTarget(img(inPost('<img id="t" src="/i.png">'), { w: 200, h: 1000, nw: 400, nh: 2000 }), POST)).toBe(false);
  });
});
