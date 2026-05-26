import { CONFIG } from '../../config';
import { Product } from '../types';


// 502/429 등 일시적 오류 재시도
async function fetchWithRetry(url: string, options: RequestInit, retries = 3): Promise<Response> {
  for (let i = 0; i < retries; i++) {
    const res = await fetch(url, options);
    if (res.status !== 502 && res.status !== 429 && res.status !== 529) return res;
    const wait = (i + 1) * 2000;
    console.error(`  ⚠️  API ${res.status} → ${wait/1000}초 후 재시도 (${i+1}/${retries})`);
    await new Promise(r => setTimeout(r, wait));
  }
  return fetch(url, options);
}

/**
 * base64 이미지를 Claude Vision으로 분석해 브랜드/상품명 추출
 * (Playwright 컨텍스트로 다운받은 이미지를 받음)
 */
export async function extractProductsFromBase64(
  base64: string,
  mimeType: string
): Promise<Product[]> {
  if (!CONFIG.anthropicApiKey) return [];

  try {
    const response = await fetchWithRetry('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': CONFIG.anthropicApiKey,
        'anthropic-version': '2023-06-01',
      },
      body: JSON.stringify({
        model: 'claude-opus-4-5',
        max_tokens: 500,
        messages: [
          {
            role: 'user',
            content: [
              {
                type: 'image',
                source: { type: 'base64', media_type: mimeType, data: base64 },
              },
              {
                type: 'text',
                text: `이 이미지에 보이는 뷰티/스킨케어/헬스 제품의 브랜드명과 상품명을 추출해줘.
제품이 없거나 불확실하면 빈 배열 반환.
반드시 JSON 배열만 반환. 마크다운이나 다른 텍스트 없이.
형식: [{"brand": "브랜드명", "name": "상품명"}, ...]
예시: [{"brand": "COSRX", "name": "스네일 96 뮤신 파워 에센스"}]
제품 없으면: []`,
              },
            ],
          },
        ],
      }),
    });

    if (!response.ok) {
      console.error(`  ⚠️  Vision API 오류: ${response.status}`);
      return [];
    }

    const data = await response.json();
    const text = data.content?.[0]?.text || '[]';
    const clean = text.replace(/```json|```/g, '').trim();
    const parsed: Array<{ brand: string; name: string }> = JSON.parse(clean);
    return parsed.map((p) => ({ ...p, source: 'image' as const }));
  } catch (err) {
    console.error('  ⚠️  Vision 분석 실패:', (err as Error).message);
    return [];
  }
}

/**
 * 게시글 텍스트에서 브랜드/상품명 추출
 */
export async function extractProductsFromText(text: string): Promise<Product[]> {
  if (!CONFIG.anthropicApiKey || !text.trim()) return [];

  try {
    const response = await fetchWithRetry('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': CONFIG.anthropicApiKey,
        'anthropic-version': '2023-06-01',
      },
      body: JSON.stringify({
        model: 'claude-haiku-4-5-20251001',
        max_tokens: 500,
        messages: [
          {
            role: 'user',
            content: `다음 샤오홍슈 게시글에서 언급된 뷰티/스킨케어/헬스 브랜드명과 상품명을 추출해줘.
반드시 JSON 배열만 반환. 마크다운이나 다른 텍스트 없이.
형식: [{"brand": "브랜드명", "name": "상품명"}, ...]
브랜드나 상품이 없으면: []

게시글:
${text.slice(0, 1000)}`,
          },
        ],
      }),
    });

    if (!response.ok) return [];

    const data = await response.json();
    const raw = data.content?.[0]?.text || '[]';
    const clean = raw.replace(/```json|```/g, '').trim();
    const parsed: Array<{ brand: string; name: string }> = JSON.parse(clean);
    return parsed.map((p) => ({ ...p, source: 'text' as const }));
  } catch {
    return [];
  }
}
