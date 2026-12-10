import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { Question, QuestionSet } from '../../src/domain/types';

/**
 * 出題バイアスのゲート（追加要件 N6／N11、2026-12-10 展開で追加）。
 * 「知識がなくても解ける手がかり」が回帰しないよう、オリジナル問題全体で次を検査する：
 * - 長さの手がかり（方向考慮：適切問題では正解が単独最長、不適切問題では正解が単独最短）… モード別に40%以下
 * - 断定表現（必ず／全て／絶対／決して／のみ等）の出現率の正解・誤答差 … 5ポイント以内
 * - ヘッジ表現（など／含む／場合がある等）の出現率の正解・誤答差 … 5ポイント以内
 * - 問題文とのキーワード重複が最大の選択肢が正解になる割合 … 偶然の水準＋10ポイント以内
 * - 数値選択肢で正解が中央2位以内に入る割合 … 75%以下（サンプルが30件以上のとき）
 * 公式過去問は出題時の原文そのものなので対象外（計測のみ別途報告）。
 */
const dir = join(__dirname, '../../src/content/questions');
const sets: QuestionSet[] = readdirSync(dir)
  .filter((f) => f.endsWith('.json'))
  .map((f) => JSON.parse(readFileSync(join(dir, f), 'utf-8')) as QuestionSet);
const originals = sets.flatMap((s) => s.questions).filter((q) => q.source.kind === 'original');

const ASSERT = ['必ず', '全て', 'すべて', '絶対', '決して', 'のみ', '一切', '常に'];
const HEDGE = ['含む', 'など', '場合がある', 'ことがある', '原則として', '一般的に', '限らない'];
const WRONG_STEM = /不適切|誤っている|誤りは|間違っている/;

interface Part {
  q: Question;
  texts: string[];
  answerIdx: number;
}
function choiceParts(qs: Question[]): Part[] {
  const out: Part[] = [];
  for (const q of qs) {
    for (const p of q.parts) {
      if (p.kind !== 'choice') continue;
      const ans = p.answer as unknown;
      if (Array.isArray(ans)) continue;
      const idx = p.choices.findIndex((c) => c.id === String(ans));
      if (idx < 0 || p.choices.length < 2) continue;
      out.push({ q, texts: p.choices.map((c) => c.text), answerIdx: idx });
    }
  }
  return out;
}

function tokens(text: string): Set<string> {
  const out = new Set<string>();
  for (const m of text.matchAll(/[一-龯]{2,}|[ァ-ヶー]{3,}|[A-Za-z][A-Za-z0-9]{2,}/g)) out.add(m[0]);
  return out;
}

function lengthCue(part: Part): boolean {
  const lens = part.texts.map((t) => t.length);
  const a = lens[part.answerIdx]!;
  const target = WRONG_STEM.test(part.q.stem) ? Math.min(...lens) : Math.max(...lens);
  return a === target && lens.filter((l) => l === target).length === 1;
}

describe('出題バイアスのゲート（N6／N11）', () => {
  const groups: Record<string, Part[]> = {
    'FP（2級・3級）オリジナル': choiceParts(originals.filter((q) => q.exam !== 'lit')),
    '金融リテラシー オリジナル': choiceParts(originals.filter((q) => q.exam === 'lit')),
  };

  for (const [name, parts] of Object.entries(groups)) {
    it(`${name}: 長さが正答の手がかりになる割合が40%以下（現在 ${parts.length} パート）`, () => {
      const cue = parts.filter(lengthCue).length;
      expect(cue / parts.length).toBeLessThanOrEqual(0.4);
    });
  }

  const all = Object.values(groups).flat();

  it('断定表現の出現率が正解と誤答で大きく乖離しない（5ポイント以内）', () => {
    let c = 0, cn = 0, w = 0, wn = 0;
    for (const p of all) {
      p.texts.forEach((t, i) => {
        const has = ASSERT.some((x) => t.includes(x));
        if (i === p.answerIdx) { cn++; if (has) c++; } else { wn++; if (has) w++; }
      });
    }
    expect(Math.abs(c / cn - w / wn)).toBeLessThanOrEqual(0.05);
  });

  it('ヘッジ表現の出現率が正解と誤答で大きく乖離しない（5ポイント以内）', () => {
    let c = 0, cn = 0, w = 0, wn = 0;
    for (const p of all) {
      p.texts.forEach((t, i) => {
        const has = HEDGE.some((x) => t.includes(x));
        if (i === p.answerIdx) { cn++; if (has) c++; } else { wn++; if (has) w++; }
      });
    }
    expect(Math.abs(c / cn - w / wn)).toBeLessThanOrEqual(0.05);
  });

  it('問題文とのキーワード重複が最大の選択肢が正解になる割合が偶然＋10ポイント以内', () => {
    let top = 0, n = 0, chanceSum = 0;
    for (const p of all) {
      const st = tokens(p.q.stem);
      const ovs = p.texts.map((t) => [...tokens(t)].filter((x) => st.has(x)).length);
      const max = Math.max(...ovs);
      if (max === 0) continue;
      n++;
      chanceSum += 1 / p.texts.length;
      if (ovs[p.answerIdx] === max && ovs.filter((x) => x === max).length === 1) top++;
    }
    expect(top / n).toBeLessThanOrEqual(chanceSum / n + 0.1);
  });

  it('数値選択肢では正解が中央に偏らない（75%以下、30件以上のとき）', () => {
    const numRe = /^[-+−\d,\.％%万円億千円月年日歳倍割以上以下約・／/()（）~〜－-\s、。]+$/;
    let mid = 0, n = 0;
    for (const p of all) {
      if (!p.texts.every((t) => numRe.test(t) && /\d/.test(t))) continue;
      const vals = p.texts.map((t) => {
        const m = t.replace(/,/g, '').match(/-?\d+(?:\.\d+)?/);
        return m ? Number(m[0]) : NaN;
      });
      if (vals.some(Number.isNaN) || new Set(vals).size !== vals.length) continue;
      n++;
      const rank = [...vals].sort((a, b) => a - b).indexOf(vals[p.answerIdx]!);
      if (rank === 1 || rank === 2) mid++;
    }
    if (n >= 30) expect(mid / n).toBeLessThanOrEqual(0.75);
  });
});
