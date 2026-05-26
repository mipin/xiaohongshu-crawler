import { XHSCrawler } from './crawler';
import { CONFIG } from '../config';
import { appendRowToSheet } from './utils/sheets';
import { Post } from './types';
import * as fs from 'fs';
import * as path from 'path';

async function main() {
  const isLoginMode = process.argv.includes('--login');
  const crawler = new XHSCrawler();

  console.log('🔴 샤오홍슈 크롤러 시작');
  console.log(`📋 키워드: ${CONFIG.keywords.join(', ')}`);
  console.log(`📦 키워드당 최대 ${CONFIG.maxPostsPerKeyword}개`);
  if (CONFIG.anthropicApiKey) {
    console.log('🤖 Claude Vision 활성화 → 이미지 상품 분석 ON');
  } else {
    console.log('💡 Claude Vision 비활성화 → 텍스트 상품 분석만');
  }
  console.log('');

  await crawler.init();

  if (isLoginMode) {
    await crawler.saveLoginSession();
    console.log('✅ 로그인 완료. npm start로 실행하세요.');
    process.exit(0);
  }

  const allPosts: Post[] = [];

  for (let ki = 0; ki < CONFIG.keywords.length; ki++) {
    const keyword = CONFIG.keywords[ki];
    console.log(`\n━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━`);
    console.log(`🔍 [${ki + 1}/${CONFIG.keywords.length}] 키워드: "${keyword}"`);
    console.log(`━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━`);

    // 1단계: 목록 수집
    let posts = await crawler.searchAndCollect(keyword);
    console.log(`  ✅ 목록 수집 완료: ${posts.length}개`);

    // 2단계: 상세 수집 + 즉시 시트 저장
    if (CONFIG.fetchDetail) {
      console.log(`\n  📄 상세 수집 시작 (수집 즉시 시트 저장)...\n`);

      for (let i = 0; i < posts.length; i++) {
        process.stdout.write(`  [${i + 1}/${posts.length}] 처리 중...\r`);
        posts[i] = await crawler.getPostDetail(posts[i]);

        // ✅ 수집 즉시 시트에 저장 (중간에 끊겨도 손실 없음)
        await appendRowToSheet(posts[i]);

        // JSON도 즉시 업데이트
        allPosts.push(posts[i]);
        saveJson(allPosts);

        const products = posts[i].products;
        if (products.length > 0) {
          process.stdout.write(`\n  🛍  상품 ${products.length}개 추출: ${products.map(p => p.brand).join(', ')}\n`);
        }
      }
      console.log(`\n  ✅ 상세 수집 완료`);
    } else {
      allPosts.push(...posts);
      saveJson(allPosts);
    }

    // 키워드 간 휴식
    if (ki < CONFIG.keywords.length - 1) {
      const breakMs =
        CONFIG.delay.keywordBreakMin +
        Math.random() * (CONFIG.delay.keywordBreakMax - CONFIG.delay.keywordBreakMin);
      console.log(`\n  ⏸  다음 키워드까지 ${Math.round(breakMs / 1000)}초 대기...\n`);
      await new Promise((r) => setTimeout(r, breakMs));
    }
  }

  console.log(`\n🎉 크롤링 완료!`);
  console.log(`   총 수집: ${allPosts.length}개`);
  console.log(`   JSON: ${CONFIG.outputJsonPath}`);
  process.exit(0);
}

function saveJson(posts: Post[]) {
  const dir = path.dirname(CONFIG.outputJsonPath);
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(CONFIG.outputJsonPath, JSON.stringify(posts, null, 2), 'utf-8');
}

main().catch((err) => {
  console.error('\n❌ 오류:', err);
  process.exit(1);
});
