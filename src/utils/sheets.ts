import { google } from 'googleapis';
import { Post } from '../types';
import { CONFIG } from '../../config';
import * as fs from 'fs';

const SCOPES = ['https://www.googleapis.com/auth/spreadsheets'];

async function getAuthClient() {
  const credentials = JSON.parse(fs.readFileSync(CONFIG.credentialsPath, 'utf-8'));
  const auth = new google.auth.GoogleAuth({ credentials, scopes: SCOPES });
  return auth.getClient();
}

const HEADER = [
  '썸네일',        // =IMAGE() 수식으로 미리보기
  '수집일시',
  '키워드',
  '게시물ID',
  '제목',
  '전체텍스트',
  '좋아요',
  '댓글',
  '작성자명',
  '작성자ID',
  '팔로워',
  '해시태그',      // #으로 시작하는 것만
  '일반태그',      // 나머지 태그
  '브랜드/상품(텍스트)',
  '브랜드/상품(이미지)',
  '게시물URL',
  '썸네일URL',
  '이미지URLs',
];

function postToRow(p: Post): any[] {
  // 해시태그 vs 일반태그 분리
  const hashtags = p.tags.filter((t) => t.startsWith('#')).join(' ');
  const normalTags = p.tags.filter((t) => !t.startsWith('#')).join(', ');

  const textProducts = p.products
    .filter((pr) => pr.source === 'text')
    .map((pr) => (pr.brand ? `${pr.brand} - ${pr.name}` : pr.name))
    .join(' | ');

  const imageProducts = p.products
    .filter((pr) => pr.source === 'image')
    .map((pr) => (pr.brand ? `${pr.brand} - ${pr.name}` : pr.name))
    .join(' | ');

  // 썸네일: Google Sheets IMAGE 수식으로 셀 내 미리보기
  const thumbnailFormula = p.thumbnailUrl
    ? `=IMAGE("${p.thumbnailUrl}",1)`
    : '';

  return [
    thumbnailFormula,
    p.crawledAt,
    p.keyword,
    p.id,
    p.title,
    p.fullText.slice(0, 500),
    p.likes,
    p.comments,
    p.authorName,
    p.authorId,
    p.authorFollowers,
    hashtags,
    normalTags,
    textProducts,
    imageProducts,
    p.postUrl,
    p.thumbnailUrl,
    p.postImageUrls.slice(0, 5).join(' | '),
  ];
}

let headerWritten = false;

export async function appendRowToSheet(post: Post): Promise<void> {
  if (!CONFIG.useGoogleSheets) return;

  try {
    const authClient = await getAuthClient();
    const sheets = google.sheets({ version: 'v4', auth: authClient as any });

    if (!headerWritten) {
      const existing = await sheets.spreadsheets.values.get({
        spreadsheetId: CONFIG.spreadsheetId,
        range: `${CONFIG.sheetName}!A1`,
      });
      if (!existing.data.values || existing.data.values.length === 0) {
        await sheets.spreadsheets.values.append({
          spreadsheetId: CONFIG.spreadsheetId,
          range: `${CONFIG.sheetName}!A1`,
          valueInputOption: 'USER_ENTERED', // 수식 적용을 위해 USER_ENTERED
          requestBody: { values: [HEADER] },
        });
      }
      headerWritten = true;
    }

    await sheets.spreadsheets.values.append({
      spreadsheetId: CONFIG.spreadsheetId,
      range: `${CONFIG.sheetName}!A1`,
      valueInputOption: 'USER_ENTERED', // =IMAGE() 수식이 실제로 렌더링되게
      requestBody: { values: [postToRow(post)] },
    });
  } catch (err) {
    console.error('  ⚠️  Sheets 저장 실패:', (err as Error).message);
  }
}

export async function appendToSheet(posts: Post[]): Promise<void> {
  if (!CONFIG.useGoogleSheets || posts.length === 0) return;
  try {
    const authClient = await getAuthClient();
    const sheets = google.sheets({ version: 'v4', auth: authClient as any });
    await sheets.spreadsheets.values.append({
      spreadsheetId: CONFIG.spreadsheetId,
      range: `${CONFIG.sheetName}!A1`,
      valueInputOption: 'USER_ENTERED',
      requestBody: { values: posts.map(postToRow) },
    });
    console.log(`📊 Google Sheets에 ${posts.length}개 저장 완료`);
  } catch (err) {
    console.error('⚠️  Sheets 배치 저장 실패:', (err as Error).message);
  }
}
