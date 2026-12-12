/** 极简 zip 解包：只支持 stored(0) / deflate(8)，用浏览器原生 DecompressionStream，不引第三方库 */
export async function unzip(data: Uint8Array): Promise<Record<string, string>> {
  const dv = new DataView(data.buffer, data.byteOffset, data.byteLength);
  let eocd = data.length - 22;
  while (eocd >= 0 && dv.getUint32(eocd, true) !== 0x06054b50) eocd--;
  if (eocd < 0) throw new Error('不是有效的 zip 数据');
  const count = dv.getUint16(eocd + 10, true);
  let p = dv.getUint32(eocd + 16, true);
  const dec = new TextDecoder();
  const jobs: Promise<[string, string]>[] = [];
  for (let i = 0; i < count; i++) {
    if (dv.getUint32(p, true) !== 0x02014b50) throw new Error('zip 目录损坏');
    const method = dv.getUint16(p + 10, true);
    const csize = dv.getUint32(p + 20, true);
    const nameLen = dv.getUint16(p + 28, true);
    const extraLen = dv.getUint16(p + 30, true);
    const commentLen = dv.getUint16(p + 32, true);
    const local = dv.getUint32(p + 42, true);
    const name = dec.decode(data.subarray(p + 46, p + 46 + nameLen));
    const start = local + 30 + dv.getUint16(local + 26, true) + dv.getUint16(local + 28, true);
    const body = data.subarray(start, start + csize);
    jobs.push(inflate(body, method).then((raw) => [name, dec.decode(raw)]));
    p += 46 + nameLen + extraLen + commentLen;
  }
  return Object.fromEntries(await Promise.all(jobs));
}

async function inflate(body: Uint8Array, method: number): Promise<Uint8Array> {
  if (method === 0) return body;
  if (method !== 8) throw new Error(`不支持的压缩方式 ${method}`);
  const stream = new Blob([body as BlobPart]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

export function base64ToBytes(b64: string): Uint8Array {
  const bin = atob(b64.replace(/\s+/g, ''));
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}
