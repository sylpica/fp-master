import { describe, expect, it } from 'vitest';
import { effectiveFilters, selectQuestions, type PracticeConfig, type UserState } from '../../src/domain/selection';
import type { Question } from '../../src/domain/types';

function q(id: string): Question {
  return {
    id,
    exam: 'g2',
    field: 'A',
    theme: 'テスト',
    source: { kind: 'original', author: 'x', basis: [{ title: 't', url: 'https://example.com/' }] },
    lawBaseDate: '2026-04-01',
    stem: id,
    parts: [{ kind: 'choice', id: 'p1', choices: [{ id: '1', text: 'a' }, { id: '2', text: 'b' }], answer: '1' }],
    requiresCalculation: false,
    status: 'verified',
    topic: 'A1-1',
  };
}

const pool = [q('new1'), q('new2'), q('wrong1'), q('bm1'), q('correct1')];
const stats = new Map([
  ['wrong1', { attempts: 1, correct: 0, lastCorrect: false, lastUnsure: false, lastAt: '2026-10-20T00:00:00Z', due: null }],
  ['bm1', { attempts: 1, correct: 1, lastCorrect: true, lastUnsure: false, lastAt: '2026-10-20T00:00:00Z', due: null }],
  ['correct1', { attempts: 2, correct: 2, lastCorrect: true, lastUnsure: false, lastAt: '2026-10-20T00:00:00Z', due: null }],
]);
const user: UserState = { stats, bookmarks: new Set(['bm1']), later: new Set(), today: '2026-10-27', weakFields: [] };
const base: PracticeConfig = { exams: ['g2'], count: 100, filter: 'all', includeCalc: false, order: 'random' };
const ids = (qs: Question[]) => qs.map((x) => x.id).sort();

describe('回答状態フィルタの複数選択（N8）', () => {
  it('effectiveFilters は旧形式（filter 単一）からも変換できる', () => {
    expect(effectiveFilters({ filter: 'all' })).toEqual([]);
    expect(effectiveFilters({ filter: 'wrong' })).toEqual(['wrong']);
    expect(effectiveFilters({ filter: 'wrong', filters: ['unanswered', 'bookmarked'] })).toEqual(['unanswered', 'bookmarked']);
    expect(effectiveFilters({ filter: 'wrong', filters: [] })).toEqual(['wrong']);
  });

  it('複数選択は和集合になる（未回答＋間違えた問題）', () => {
    const r = selectQuestions(pool, { ...base, filters: ['unanswered', 'wrong'] }, user, 1);
    expect(ids(r)).toEqual(['new1', 'new2', 'wrong1']);
  });

  it('複数選択は和集合になる（間違えた問題＋ブックマーク、重複なし）', () => {
    const r = selectQuestions(pool, { ...base, filters: ['wrong', 'bookmarked'] }, user, 1);
    expect(ids(r)).toEqual(['bm1', 'wrong1']);
  });

  it('単一選択（旧形式）の挙動は従来どおり', () => {
    expect(ids(selectQuestions(pool, { ...base, filter: 'wrong' }, user, 1))).toEqual(['wrong1']);
    expect(ids(selectQuestions(pool, { ...base, filter: 'unanswered' }, user, 1))).toEqual(['new1', 'new2']);
    expect(ids(selectQuestions(pool, { ...base, filter: 'all' }, user, 1))).toEqual(['bm1', 'correct1', 'new1', 'new2', 'wrong1']);
  });

  it('filters が空配列なら「すべて」と同じ', () => {
    expect(ids(selectQuestions(pool, { ...base, filters: [] }, user, 1))).toEqual(['bm1', 'correct1', 'new1', 'new2', 'wrong1']);
  });
});
