import dns from 'node:dns/promises';
import net from 'node:net';
import { z } from 'zod';

export const webFetchInput = z.object({
  url: z.string().trim().min(1, '请提供有效的网页链接。').max(2000, '网页链接过长。'),
  maxChars: z.number().int().min(1000).max(40000).default(24000),
});

export type WebFetchResult = {
  url: string;
  finalUrl: string;
  status: number;
  contentType: string;
  title?: string;
  description?: string;
  text: string;
  truncated: boolean;
  note?: string;
};

const MAX_REDIRECTS = 5;
const MAX_BODY_BYTES = 2 * 1024 * 1024;
const FETCH_TIMEOUT_MS = 15_000;

function isPrivateIPv4(ip: string): boolean {
  const parts = ip.split('.').map(Number);
  if (parts.length !== 4 || parts.some(n => !Number.isInteger(n) || n < 0 || n > 255)) return true;
  const [a, b] = parts;
  if (a === 0 || a === 10 || a === 127) return true;
  if (a === 169 && b === 254) return true;
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 168) return true;
  if (a === 100 && b >= 64 && b <= 127) return true;
  if (a >= 224) return true;
  return false;
}

function isPrivateIP(ip: string): boolean {
  const normalized = ip.toLowerCase().trim();
  const kind = net.isIP(normalized);
  if (kind === 4) return isPrivateIPv4(normalized);
  if (kind === 6) {
    if (normalized === '::' || normalized === '::1') return true;
    if (normalized.startsWith('fc') || normalized.startsWith('fd')) return true;
    if (normalized.startsWith('fe8') || normalized.startsWith('fe9') || normalized.startsWith('fea') || normalized.startsWith('feb')) return true;
    const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/.exec(normalized);
    if (mapped) return isPrivateIPv4(mapped[1]);
    return false;
  }
  return true;
}

async function assertSafePublicUrl(rawUrl: string): Promise<URL> {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new Error('网页链接格式无效，仅支持完整的 http:// 或 https:// 链接。');
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('仅支持抓取 http:// 或 https:// 公开网页。');
  }
  if (parsed.username || parsed.password) {
    throw new Error('不支持包含认证凭据的链接。');
  }
  const hostname = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (
    !hostname
    || hostname === 'localhost'
    || hostname.endsWith('.localhost')
    || hostname.endsWith('.local')
    || hostname.endsWith('.internal')
    || hostname.endsWith('.localdomain')
  ) {
    throw new Error('不允许访问本机或内网地址。');
  }
  if (net.isIP(hostname)) {
    if (isPrivateIP(hostname)) throw new Error('不允许访问内网或保留 IP 地址。');
    return parsed;
  }
  let addresses: { address: string }[];
  try {
    addresses = await dns.lookup(hostname, { all: true });
  } catch {
    throw new Error(`无法解析域名：${hostname}`);
  }
  if (!addresses.length || addresses.some(entry => isPrivateIP(entry.address))) {
    throw new Error('目标域名解析到受限内网地址，已拒绝抓取。');
  }
  return parsed;
}

function decodeHtmlEntities(input: string): string {
  const named: Record<string, string> = {
    '&nbsp;': ' ',
    '&amp;': '&',
    '&lt;': '<',
    '&gt;': '>',
    '&quot;': '"',
    '&#39;': "'",
    '&apos;': "'",
    '&mdash;': '—',
    '&ndash;': '–',
    '&hellip;': '…',
    '&copy;': '©',
  };
  return input
    .replace(/&(?:nbsp|amp|lt|gt|quot|#39|apos|mdash|ndash|hellip|copy);/gi, match => named[match.toLowerCase()] ?? match)
    .replace(/&#(\d+);/g, (_, num) => {
      const code = Number(num);
      return Number.isFinite(code) && code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : '';
    })
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => {
      const code = parseInt(hex, 16);
      return Number.isFinite(code) && code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : '';
    });
}

function extractMetaContent(html: string, name: string): string | undefined {
  const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const forward = new RegExp(`<meta[^>]+(?:name|property)=["']${escaped}["'][^>]+content=["']([^"']+)["']`, 'i').exec(html);
  const reverse = forward || new RegExp(`<meta[^>]+content=["']([^"']+)["'][^>]+(?:name|property)=["']${escaped}["']`, 'i').exec(html);
  const value = reverse?.[1]?.trim();
  return value ? decodeHtmlEntities(value).replace(/\s+/g, ' ').trim() : undefined;
}

function htmlToReadableText(html: string): { title?: string; description?: string; text: string } {
  const titleMatch = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(html);
  const title = titleMatch ? decodeHtmlEntities(titleMatch[1]).replace(/\s+/g, ' ').trim() : undefined;
  const description = extractMetaContent(html, 'description') || extractMetaContent(html, 'og:description');

  const cleaned = html
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<(script|style|noscript|svg|template|iframe)\b[^>]*>[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<(?:br|hr)\b[^>]*\/?>/gi, '\n')
    .replace(/<\/(?:p|div|section|article|main|header|footer|aside|nav|li|ul|ol|tr|h[1-6]|blockquote|pre|dt|dd|figure|figcaption)>/gi, '\n')
    .replace(/<\/(?:td|th)>/gi, '\t')
    .replace(/<[^>]+>/g, ' ');

  const text = decodeHtmlEntities(cleaned)
    .replace(/\r\n?/g, '\n')
    .replace(/[ \f\v\u00a0]+/g, ' ')
    .replace(/\t+/g, '\t')
    .split('\n')
    .map(line => line.trim())
    .filter(Boolean)
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

  return { title, description, text };
}

async function readBodyWithLimit(response: globalThis.Response, limitBytes: number): Promise<string> {
  const reader = response.body?.getReader();
  if (!reader) return '';
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value) continue;
      if (total + value.byteLength > limitBytes) {
        const remaining = limitBytes - total;
        if (remaining > 0) chunks.push(value.subarray(0, remaining));
        await reader.cancel().catch(() => {});
        break;
      }
      chunks.push(value);
      total += value.byteLength;
    }
  } finally {
    reader.releaseLock();
  }
  return Buffer.concat(chunks).toString('utf8');
}

export async function fetchWebPage(rawInput: unknown): Promise<WebFetchResult> {
  const { url, maxChars } = webFetchInput.parse(rawInput);
  let current = await assertSafePublicUrl(url);
  let response: globalThis.Response | undefined;

  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    response = await fetch(current.toString(), {
      method: 'GET',
      redirect: 'manual',
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
      headers: {
        'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
        Accept: 'text/html,application/xhtml+xml,application/json,text/plain;q=0.9,*/*;q=0.8',
        'Accept-Language': 'zh-CN,zh;q=0.9,en;q=0.8',
      },
    });
    if (response.status >= 300 && response.status < 400) {
      const location = response.headers.get('location');
      await response.body?.cancel().catch(() => {});
      if (!location) break;
      if (hop === MAX_REDIRECTS) throw new Error('网页重定向次数过多。');
      current = await assertSafePublicUrl(new URL(location, current).toString());
      continue;
    }
    break;
  }

  if (!response) throw new Error('未能获取网页响应。');
  const contentType = (response.headers.get('content-type') || 'text/plain').split(';')[0].trim().toLowerCase();
  if (!response.ok) {
    await response.body?.cancel().catch(() => {});
    throw new Error(`目标网页返回状态码 ${response.status}，无法读取内容。`);
  }
  if (!/^(text\/|application\/(?:json|xml|xhtml\+xml|javascript))/.test(contentType)) {
    await response.body?.cancel().catch(() => {});
    throw new Error(`该链接返回非文本内容（${contentType}），暂不支持直接文本读取。`);
  }

  const rawBody = await readBodyWithLimit(response, MAX_BODY_BYTES);
  const isHtml = contentType.includes('html') || /^\s*<!doctype html|^\s*<html/i.test(rawBody);
  const extracted = isHtml ? htmlToReadableText(rawBody) : { text: rawBody.trim() };
  const truncated = extracted.text.length > maxChars;
  const text = truncated ? `${extracted.text.slice(0, maxChars)}\n\n[已截断，仅展示前 ${maxChars} 字符]` : extracted.text;
  const note = isHtml && extracted.text.length < 120
    ? '抓取到的静态正文很少，该页面可能依赖前端 JavaScript 动态渲染。'
    : undefined;

  return {
    url,
    finalUrl: current.toString(),
    status: response.status,
    contentType,
    ...(extracted.title ? { title: extracted.title } : {}),
    ...(extracted.description ? { description: extracted.description } : {}),
    text,
    truncated,
    ...(note ? { note } : {}),
  };
}
