/** 与原站相同的图床：i.111666.best（随机 Auth-Token，无需注册） */
export async function uploadImage(blob: Blob): Promise<string> {
  const form = new FormData();
  form.append('image', blob, blob.type === 'image/png' ? 'image.png' : blob.type === 'image/jpeg' ? 'image.jpg' : 'image.webp');
  const res = await fetch('https://i.111666.best/image', {
    method: 'POST',
    headers: { 'Auth-Token': crypto.randomUUID().replace(/-/g, '') },
    body: form,
    mode: 'cors',
  });
  const json = (await res.json()) as { ok: boolean; src?: string; error?: string };
  if (!json.ok || !json.src) throw new Error(json.error || `上传失败 HTTP ${res.status}`);
  return 'https://i.111666.best' + json.src;
}
