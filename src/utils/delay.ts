/**
 * 랜덤 딜레이 유틸 - 봇 감지 회피용
 */

export const randomDelay = async (minMs: number, maxMs: number): Promise<void> => {
  // 약간의 가우시안 느낌 주기 (완전 균등 분포보다 자연스러움)
  const base = Math.random() * (maxMs - minMs) + minMs;
  const jitter = (Math.random() - 0.5) * (maxMs - minMs) * 0.1;
  const ms = Math.max(minMs, Math.min(maxMs, Math.round(base + jitter)));

  process.stdout.write(`  ⏳ ${ms}ms 대기 중...`);
  await sleep(ms);
  process.stdout.write('\r' + ' '.repeat(30) + '\r');
};

export const occasionalLongBreak = async (
  chance: number,
  minMs: number,
  maxMs: number
): Promise<void> => {
  if (Math.random() < chance) {
    const ms = Math.floor(Math.random() * (maxMs - minMs) + minMs);
    console.log(`\n  ☕ 자연스러운 긴 휴식 (${Math.round(ms / 1000)}초)...\n`);
    await sleep(ms);
  }
};

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
