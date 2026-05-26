import { chromium, BrowserContext, Page } from 'playwright';
import { randomDelay, occasionalLongBreak } from './utils/delay';
import { extractProductsFromBase64, extractProductsFromText } from './utils/vision';
import { CONFIG } from '../config';
import { Post, Product } from './types';
import * as fs from 'fs';
import * as readline from 'readline';

const SELECTORS = {
  noteItem: '.note-item',
  noteId: 'a.cover',
  title: '.title span',
  likes: '.like-wrapper .count',
  authorName: '.author .name',
  authorId: '.author a',
  thumbnail: 'img.cover-image, img',
  // 상세 페이지
  comments: '.chat-icon .count',
  tags: '.tag',
  authorFollowers: '.info-item:first-child .count',
  postImages: '.note-slider img, .swiper-slide img, .media-container img',
};

export class XHSCrawler {
  private context!: BrowserContext;

  async init(): Promise<void> {
    const browser = await chromium.launch({
      headless: CONFIG.headless,
      args: ['--no-sandbox', '--disable-blink-features=AutomationControlled'],
    });

    this.context = await browser.newContext({
      userAgent:
        'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
      viewport: { width: 1280, height: 900 },
      locale: 'zh-CN',
    });

    await this.context.addInitScript(() => {
      Object.defineProperty(navigator, 'webdriver', { get: () => undefined });
    });

    if (fs.existsSync(CONFIG.cookiesPath)) {
      const cookies = JSON.parse(fs.readFileSync(CONFIG.cookiesPath, 'utf-8'));
      await this.context.addCookies(cookies);
      console.log('✅ 저장된 세션으로 로그인 복원 완료');
    } else {
      console.log('⚠️  cookies.json 없음 → --login 옵션으로 먼저 로그인하세요');
    }
  }

  async saveLoginSession(): Promise<void> {
    const page = await this.context.newPage();
    await page.goto('https://www.rednote.com', { waitUntil: 'domcontentloaded', timeout: 60000 });

    console.log('\n📱 브라우저 창에서 샤오홍슈에 로그인해주세요.');
    console.log('   로그인 완료 후 여기서 Enter를 누르세요...\n');

    const rl = readline.createInterface({ input: process.stdin });
    await new Promise<void>((resolve) => rl.once('line', () => { rl.close(); resolve(); }));

    const cookies = await this.context.cookies();
    fs.writeFileSync(CONFIG.cookiesPath, JSON.stringify(cookies, null, 2));
    console.log('💾 쿠키 저장 완료 → cookies.json');
    await page.close();
  }

  async searchAndCollect(keyword: string): Promise<Post[]> {
    const page = await this.context.newPage();
    const posts: Map<string, Post> = new Map();

    const url = `https://www.rednote.com/search_result?keyword=${encodeURIComponent(keyword)}&source=web_search_result_notes&type=51`;
    console.log(`\n  🔗 ${url}`);

    await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 30000 });
    await randomDelay(CONFIG.delay.pageLoadMin, CONFIG.delay.pageLoadMax);

    let noNewPostsCount = 0;

    while (posts.size < CONFIG.maxPostsPerKeyword) {
      const prevSize = posts.size;
      await this.collectVisiblePosts(page, posts, keyword);
      console.log(`  📌 수집 중: ${posts.size}/${CONFIG.maxPostsPerKeyword}개`);

      if (posts.size >= CONFIG.maxPostsPerKeyword) break;

      if (posts.size === prevSize) {
        noNewPostsCount++;
        if (noNewPostsCount >= 3) {
          console.log('  ⚠️  더 이상 새 게시물 없음 → 다음 키워드로');
          break;
        }
      } else {
        noNewPostsCount = 0;
      }

      await page.evaluate(() => window.scrollBy(0, 700 + Math.random() * 300));
      await randomDelay(CONFIG.delay.scrollMin, CONFIG.delay.scrollMax);
      await occasionalLongBreak(
        CONFIG.delay.longBreakChance,
        CONFIG.delay.longBreakMin,
        CONFIG.delay.longBreakMax
      );
    }

    await page.close();
    return Array.from(posts.values());
  }

  private async collectVisiblePosts(page: Page, posts: Map<string, Post>, keyword: string): Promise<void> {
    const items = await page.$$eval(
      SELECTORS.noteItem,
      (els, selectors) =>
        els.map((el) => {
          const coverEl = el.querySelector(selectors.noteId) as HTMLAnchorElement | null;
          const href = coverEl?.href || '';
          const idMatch = href.match(/\/explore\/([a-f0-9]+)/) || href.match(/\/search_result\/([a-f0-9]+)/);
          const id = idMatch ? idMatch[1] : href;

          const authorEl = el.querySelector(selectors.authorId) as HTMLAnchorElement | null;
          const authorHref = authorEl?.href || '';
          const authorIdMatch = authorHref.match(/\/user\/profile\/([^?]+)/);
          const imgEl = el.querySelector(selectors.thumbnail) as HTMLImageElement | null;

          return {
            id,
            title: el.querySelector(selectors.title)?.textContent?.trim() || '',
            likes: el.querySelector(selectors.likes)?.textContent?.trim() || '0',
            authorName: el.querySelector(selectors.authorName)?.textContent?.trim() || '',
            authorId: authorIdMatch ? authorIdMatch[1] : '',
            thumbnailUrl: imgEl?.src || '',
            postUrl: href,
          };
        }),
      SELECTORS
    );

    for (const item of items) {
      if (item.id && !posts.has(item.id)) {
        posts.set(item.id, {
          ...item,
          keyword,
          fullText: '',
          caption: '',
          comments: '0',
          authorFollowers: '',
          postImageUrls: [],
          tags: [],
          products: [],
          crawledAt: new Date().toISOString(),
        });
      }
    }
  }

  async getPostDetail(post: Post): Promise<Post> {
    if (!post.postUrl) return post;

    const page = await this.context.newPage();
    try {
      await page.goto(post.postUrl, { waitUntil: 'domcontentloaded', timeout: 20000 });
      await randomDelay(CONFIG.delay.detailMin, CONFIG.delay.detailMax);

      // 페이지 전체 텍스트 + 이미지 URL 수집
      const detail = await page.evaluate((selectors) => {
        // 게시글 전체 텍스트 (광고/UI 요소 제외하고 본문 영역)
        const bodyEl = (
          document.querySelector('#detail-desc') ||
          document.querySelector('.note-content') ||
          document.querySelector('.content')
        ) as HTMLElement | null;
        const fullText = bodyEl?.innerText?.trim() || (document.body as HTMLElement).innerText.slice(0, 3000);

        // 댓글 수
        const comments = document.querySelector(selectors.comments)?.textContent?.trim() || '0';

        // 팔로워 수
        const authorFollowers =
          document.querySelector(selectors.authorFollowers)?.textContent?.trim() || '';

        // 태그
        // 명시적 태그 수집
        const explicitTags: string[] = Array.from(document.querySelectorAll(selectors.tags))
          .map((t) => t.textContent?.trim() || '')
          .filter(Boolean);

        // 본문 텍스트에서 #해시태그 추출
        const hashtagMatches = fullText.match(/#[\w\u4e00-\u9fff\uac00-\ud7a3]+/g) || [];
        const hashtags: string[] = [...new Set(hashtagMatches)];

        // 병합 (중복 제거)
        const tags = [...new Set([...explicitTags, ...hashtags])];

        // 게시글 내 이미지 URLs (썸네일 말고 본문 이미지)
        const imgEls = Array.from(document.querySelectorAll(selectors.postImages)) as HTMLImageElement[];
        const postImageUrls = [...new Set(imgEls.map((i) => i.src).filter((s) => s && s.startsWith('http')))];

        return { fullText, comments, authorFollowers, tags, postImageUrls };
      }, SELECTORS);

      // 텍스트에서 상품 추출
      const textProducts = await extractProductsFromText(detail.fullText);

      // 이미지에서 상품 추출 (최대 3장, Playwright 컨텍스트로 다운로드)
      let imageProducts: Product[] = [];
      if (CONFIG.anthropicApiKey && detail.postImageUrls.length > 0) {
        const imagesToAnalyze = detail.postImageUrls.slice(0, 3);
        const results = await Promise.all(
          imagesToAnalyze.map(async (url) => {
            try {
              // 쿠키 포함된 브라우저 컨텍스트로 이미지 다운로드
              const res = await this.context.request.get(url, {
                headers: {
                  'Referer': 'https://www.rednote.com/',
                  'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36',
                },
              });
              if (!res.ok()) return [];
              const buffer = await res.body();
              const base64 = buffer.toString('base64');
              const contentType = res.headers()['content-type'] || 'image/jpeg';
              return extractProductsFromBase64(base64, contentType);
            } catch {
              return [];
            }
          })
        );
        imageProducts = results.flat();
      }

      // 중복 제거 후 병합
      const allProducts = [...textProducts, ...imageProducts].filter(
        (p, i, arr) => arr.findIndex((q) => q.brand === p.brand && q.name === p.name) === i
      );

      return { ...post, ...detail, products: allProducts };
    } catch (err) {
      console.error(`  ⚠️  상세 수집 실패 (${post.id}):`, (err as Error).message);
      return post;
    } finally {
      await page.close();
    }
  }
}
