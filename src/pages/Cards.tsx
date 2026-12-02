import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { useLiveQuery } from 'dexie-react-hooks';
import { cardFieldFor, useContent, type StudyCard } from '../content/store';
import { db } from '../db/db';
import { recordAttempt } from '../db/repo';
import { contentGradeOfUnit, fieldIdsFor, fieldsFor } from '../domain/exam';
import { createRng, newSeed, shuffle } from '../domain/random';
import { localDate, type Rating } from '../domain/srs';
import type { FieldId } from '../domain/types';
import { setSetting, useSettings } from '../state/settings';
import { useExamKey } from '../ui/hooks';
import { PageTitle } from '../ui/Layout';
import { Empty, ReviewBadge } from '../ui/common';
import { setTermState } from './Glossary';

type Mode = 'due' | 'weak' | 'new' | 'all';

/** 単語帳の中断セッションを保存する固定ID（再開できるのは常に最新の1件） */
export const CARDS_RUN_SESSION_ID = 'cards-run';

type CardRunConfig = { tally: { good: number; hard: number; again: number }; results: Record<string, Rating | 'skip'> };

/** カードの出題面（最初に見せる側）と解答面を返す。reversed のときは表裏を入れ替える */
export function cardSides(card: StudyCard, reversed: boolean): { prompt: string; answer: string } {
  return reversed ? { prompt: card.back, answer: card.front } : { prompt: card.front, answer: card.back };
}

/** スワイプで「答えずに次へ送る」が確定する移動量（px）。左右どちらでも、評価も復習記録も付けずに送るだけ */
export const SWIPE_THRESHOLD_PX = 80;

export function isCardSwipe(dx: number): boolean {
  return Math.abs(dx) >= SWIPE_THRESHOLD_PX;
}

export function CardsHomePage() {
  const { cards } = useContent();
  const settings = useSettings();
  const exam = useExamKey();
  const srs = useLiveQuery(() => db.srs.where('key').startsWith('c:').toArray(), []);
  const favStates = useLiveQuery(() => db.termState.toArray(), []);
  const token = settings ? contentGradeOfUnit(settings.unit) : 3;
  const favCount = useMemo(() => {
    const favs = new Set((favStates ?? []).filter((s) => s.favorite).map((s) => s.termId));
    return cards.filter((c) => c.termId && favs.has(c.termId) && c.grades.includes(token)).length;
  }, [cards, favStates, token]);
  const [fields, setFields] = useState<FieldId[]>([]);
  const [kind, setKind] = useState<'' | 'term' | 'fact'>('');
  const savedRun = useLiveQuery(() => db.sessions.get(CARDS_RUN_SESSION_ID), []);
  const nav = useNavigate();
  const reversed = settings?.cardsReversed ?? false;
  const mine = cards.filter((c) => c.grades.includes(token));
  const today = localDate();
  const due = srs?.filter((s) => s.due <= today && mine.some((c) => `c:${c.id}` === s.key)).length ?? 0;
  const seen = new Set(srs?.map((s) => s.key.slice(2)));
  const start = (mode: Mode) => {
    const p = new URLSearchParams({ mode });
    if (fields.length) p.set('fields', fields.join(','));
    if (kind) p.set('kind', kind);
    nav(`/cards/run?${p}`);
  };
  return (
    <div className="space-y-4">
      <PageTitle sub={`${token === 'lit' ? '金融リテラシー検定' : `${token}級`}：${mine.length}枚（用語${mine.filter((c) => c.kind === 'term').length}・数字/公式${mine.filter((c) => c.kind === 'fact').length}）`}>単語帳</PageTitle>
      <div className="grid gap-2">
        {savedRun && !savedRun.finishedAt && savedRun.index < savedRun.itemIds.length && (
          <div className="flex gap-2">
            <button className="btn-primary flex-1" onClick={() => nav('/cards/run?resume=1')}>
              前回の続きを再開（{savedRun.index + 1}枚目／{savedRun.itemIds.length}枚）
            </button>
            <button
              className="btn-ghost"
              onClick={() => void db.sessions.delete(CARDS_RUN_SESSION_ID)}
              aria-label="中断した単語帳を破棄"
            >
              破棄
            </button>
          </div>
        )}
        <button className="btn-primary" onClick={() => start('due')} disabled={!due}>
          今日の復習カード（{due}枚）
        </button>
        <div className="grid grid-cols-3 gap-2">
          <button className="btn-secondary" onClick={() => start('weak')}>
            苦手優先
          </button>
          <button className="btn-secondary" onClick={() => start('new')}>
            新しいカード（{mine.filter((c) => !seen.has(c.id)).length}）
          </button>
          <button className="btn-secondary" onClick={() => start('all')}>
            すべて
          </button>
        </div>
        <button className="btn-secondary" onClick={() => nav('/cards/run?mode=all&fav=1')} disabled={!favCount}>
          ★ お気に入り用語のカード（{favCount}枚）
        </button>
      </div>
      <section className="card space-y-3">
        <h2 className="label">分野（未選択はすべて）</h2>
        <div className="flex flex-wrap gap-2">
          {fieldIdsFor(exam).map((f) => (
            <button key={f} className={`chip ${fields.includes(f) ? 'chip-on' : ''}`} onClick={() => setFields(fields.includes(f) ? fields.filter((x) => x !== f) : [...fields, f])} aria-pressed={fields.includes(f)}>
              {fieldsFor(exam)[f].short}
            </button>
          ))}
        </div>
        <h2 className="label">種類</h2>
        <div className="flex gap-2">
          {(['', 'term', 'fact'] as const).map((k) => (
            <button key={k} className={`chip ${kind === k ? 'chip-on' : ''}`} onClick={() => setKind(k)}>
              {{ '': 'すべて', term: '用語', fact: '数字・期限・公式' }[k]}
            </button>
          ))}
        </div>
        <h2 className="label">見せ方（表裏）</h2>
        <div className="flex flex-wrap gap-2">
          <button className={`chip ${!reversed ? 'chip-on' : ''}`} onClick={() => void setSetting('cardsReversed', false)} aria-pressed={!reversed}>
            表から（用語・問い→答え）
          </button>
          <button className={`chip ${reversed ? 'chip-on' : ''}`} onClick={() => void setSetting('cardsReversed', true)} aria-pressed={reversed}>
            裏から（答え→用語・問い）
          </button>
        </div>
      </section>
      <p className="text-sm text-slate-600 dark:text-slate-400">カードをタップすると裏返ります。横にスワイプすると、答えずに次のカードへ送れます（復習の記録には残りません）。</p>
    </div>
  );
}

export function CardsRunPage() {
  const { cards } = useContent();
  const settings = useSettings();
  const [params] = useSearchParams();
  const [deck, setDeck] = useState<StudyCard[] | null>(null);
  const [i, setI] = useState(0);
  const [flipped, setFlipped] = useState(false);
  const [tally, setTally] = useState({ good: 0, hard: 0, again: 0 });
  const [results, setResults] = useState<Record<string, Rating | 'skip'>>({});
  const start = useRef(Date.now());
  const drag = useRef<{ x: number } | null>(null);
  const suppressClick = useRef(false);
  const [dx, setDx] = useState(0);

  useEffect(() => {
    if (!settings || deck) return;
    (async () => {
      // 中断した単語帳の再開：保存済みのデッキ・位置・評価を復元する（2026-12-02 共通要件 R5）
      if (params.get('resume')) {
        const saved = await db.sessions.get(CARDS_RUN_SESSION_ID);
        if (saved && !saved.finishedAt && saved.itemIds.length > 0) {
          const byId = new Map(cards.map((c) => [c.id, c]));
          const restored = saved.itemIds.map((cid) => byId.get(cid)).filter((c): c is StudyCard => !!c);
          if (restored.length > 0) {
            const cfg = (saved.config ?? {}) as Partial<CardRunConfig>;
            setDeck(restored);
            setI(Math.min(saved.index, restored.length));
            setTally(cfg.tally ?? { good: 0, hard: 0, again: 0 });
            setResults(cfg.results ?? {});
            return;
          }
        }
      }
      const token = contentGradeOfUnit(settings.unit);
      const mode = (params.get('mode') ?? 'all') as Mode;
      const fields = params.get('fields')?.split(',') ?? [];
      const kind = params.get('kind');
      const termIds = params.get('term')?.split(',');
      let pool = cards.filter((c) => c.grades.includes(token) && (!fields.length || fields.includes(cardFieldFor(c, settings.unit))) && (!kind || c.kind === kind));
      if (termIds) pool = cards.filter((c) => c.termId && termIds.includes(c.termId));
      if (params.get('fav')) {
        // お気に入り登録した用語のカード（用語カード＋その用語に紐づく数字・公式カード）
        const favs = new Set((await db.termState.toArray()).filter((s) => s.favorite).map((s) => s.termId));
        pool = pool.filter((c) => c.termId && favs.has(c.termId));
      }
      const srs = new Map((await db.srs.where('key').startsWith('c:').toArray()).map((s) => [s.key.slice(2), s]));
      const today = localDate();
      const rng = createRng(newSeed());
      if (mode === 'due') pool = pool.filter((c) => (srs.get(c.id)?.due ?? '9999') <= today);
      if (mode === 'new') pool = pool.filter((c) => !srs.has(c.id));
      pool = shuffle(pool, rng);
      if (mode === 'weak') pool = [...pool].sort((a, b) => (srs.get(a.id)?.ease ?? 2.5) - (srs.get(b.id)?.ease ?? 2.5) || (srs.get(b.id)?.lapses ?? 0) - (srs.get(a.id)?.lapses ?? 0));
      setDeck(pool.slice(0, 30));
    })();
  }, [settings, cards, params, deck]);

  const card = deck?.[i];
  const reversed = settings?.cardsReversed ?? false;
  const sides = card ? cardSides(card, reversed) : null;
  const termState = useLiveQuery(() => (card?.termId ? db.termState.get(card.termId) : undefined), [card?.termId]);

  // 中断・再開のため、進行状況（デッキ・位置・評価）をセッションとして保存する。完了したら finishedAt を付け、再開対象から外す
  // 用語ページからの1枚だけの暗記カードは対象外（中断中のデッキを上書きしない）
  useEffect(() => {
    if (!deck || deck.length === 0 || params.get('term')) return;
    const now = new Date().toISOString();
    void db.sessions.put({
      id: CARDS_RUN_SESSION_ID,
      kind: 'cards',
      title: '単語帳',
      config: { tally, results } satisfies CardRunConfig,
      itemIds: deck.map((c) => c.id),
      answers: {},
      flagged: [],
      index: i,
      startedAt: now,
      updatedAt: now,
      ...(i >= deck.length ? { finishedAt: now } : {}),
    });
  }, [deck, i, tally, results]);

  const rate = async (r: Rating) => {
    if (!card) return;
    await recordAttempt(
      { itemId: card.id, itemKind: 'card', field: cardFieldFor(card, settings?.unit), correct: r !== 'again', unsure: r === 'hard', timeMs: Date.now() - start.current, mode: 'cards' },
      r,
    );
    setTally((t) => ({ ...t, [r === 'easy' ? 'good' : r]: t[r === 'easy' ? 'good' : r] + 1 }));
    setResults((prev) => ({ ...prev, [card.id]: r }));
    setFlipped(false);
    setDx(0);
    setI(i + 1);
    start.current = Date.now();
  };

  // スワイプ用：答えていない扱いで次へ送る。評価・復習記録（SRS）は付けず、既存の記録も上書きしない
  const skip = () => {
    if (!card) return;
    setResults((prev) => (prev[card.id] ? prev : { ...prev, [card.id]: 'skip' }));
    setFlipped(false);
    setDx(0);
    setI(i + 1);
    start.current = Date.now();
  };

  // PC向けキー操作：←＝覚えていない／↓＝曖昧／→＝覚えた（ボタンと同じ評価を記録する）
  useEffect(() => {
    if (!card) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable)) return;
      if (e.key === 'ArrowLeft') {
        e.preventDefault();
        void rate('again');
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        void rate('hard');
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        void rate('good');
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const summary = useMemo(() => tally, [tally]);
  if (!deck) return <p role="status">読み込み中…</p>;
  if (deck.length === 0)
    return (
      <div className="space-y-3 pt-4">
        <Empty>対象のカードがありません。</Empty>
        <Link to="/cards" className="btn-secondary w-full">
          戻る
        </Link>
      </div>
    );
  if (!card) {
    // 終了画面：今回の全カードを評価タグと答え（定義）付きで並べる（2026-12-02 共通要件 R9）
    const tag = (c: StudyCard) => {
      const r = results[c.id];
      if (r === 'good' || r === 'easy') return <span className="badge bg-emerald-100 text-emerald-800 dark:bg-emerald-900/50 dark:text-emerald-200">覚えた</span>;
      if (r === 'hard') return <span className="badge bg-amber-100 text-amber-800 dark:bg-amber-900/50 dark:text-amber-200">曖昧</span>;
      if (r === 'again') return <span className="badge bg-rose-100 text-rose-800 dark:bg-rose-900/50 dark:text-rose-200">覚えていない</span>;
      return <span className="badge bg-slate-200 text-slate-700 dark:bg-slate-700 dark:text-slate-200">未評価</span>;
    };
    return (
      <div className="space-y-4 pt-6">
        <div className="text-center">
          <h1 className="text-xl font-bold">おつかれさまでした</h1>
          <p className="mt-1">
            覚えた {summary.good}／曖昧 {summary.hard}／覚えていない {summary.again}
          </p>
        </div>
        <ul className="card divide-y divide-slate-100 p-0 dark:divide-slate-800">
          {deck.map((c) => {
            const s = cardSides(c, reversed);
            const row = (
              <>
                <div className="flex items-center gap-2">
                  {tag(c)}
                  <span className="font-semibold">{s.prompt}</span>
                </div>
                <p className="mt-1 text-sm leading-relaxed text-slate-600 dark:text-slate-400">{s.answer}</p>
              </>
            );
            return (
              <li key={c.id} className="px-4 py-3">
                {c.termId ? (
                  <Link to={`/glossary/${c.termId}`} className="block">
                    {row}
                  </Link>
                ) : (
                  row
                )}
              </li>
            );
          })}
        </ul>
        <Link to="/cards" className="btn-primary w-full">
          単語帳に戻る
        </Link>
        <Link to="/" className="btn-ghost w-full">
          ホームへ
        </Link>
      </div>
    );
  }

  return (
    <div className="flex min-h-[calc(100dvh-2rem)] flex-col gap-4 pt-3">
      <div className="flex items-center justify-between gap-2 text-sm text-slate-600 dark:text-slate-400">
        <Link to="/cards" className="min-h-10 px-1">
          ← 終了
        </Link>
        <div className="flex items-center gap-2">
          <span className="tabular-nums">
            {i + 1} / {deck.length}
          </span>
          {card.termId && (
            <button
              type="button"
              className={`chip ${termState?.favorite ? 'chip-on' : ''}`}
              aria-pressed={!!termState?.favorite}
              aria-label="この用語をお気に入りに登録"
              onClick={() => void setTermState(card.termId!, { favorite: !termState?.favorite })}
            >
              ☆ お気に入り
            </button>
          )}
          <button
            type="button"
            className={`chip ${reversed ? 'chip-on' : ''}`}
            aria-pressed={reversed}
            onClick={() => {
              void setSetting('cardsReversed', !reversed);
              setFlipped(false);
            }}
          >
            表裏入替
          </button>
        </div>
      </div>
      <div className="-mt-2 h-1.5 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800" aria-hidden>
        <div className="h-full rounded-full bg-brand-500 transition-all" style={{ width: `${(i / deck.length) * 100}%` }} />
      </div>
      <button
        type="button"
        aria-label={flipped ? `裏面：${sides?.answer}。タップで表に戻す` : `表面：${sides?.prompt}。タップで裏返す`}
        onClick={() => {
          // スワイプ（少しでも横に動いたドラッグ）の直後に来るクリックでは裏返さない
          if (suppressClick.current) {
            suppressClick.current = false;
            return;
          }
          setFlipped(!flipped);
        }}
        onPointerDown={(e) => {
          drag.current = { x: e.clientX };
          // 指がカードの外へ出ても pointerup をこの要素で受け取る（速いスワイプで指が要素に追いつかれなくても取りこぼさない）
          try {
            e.currentTarget.setPointerCapture(e.pointerId);
          } catch {
            // キャプチャできない環境でも、判定はイベント座標で行うため動作は継続できる
          }
        }}
        onPointerMove={(e) => {
          if (drag.current) setDx(e.clientX - drag.current.x);
        }}
        onPointerUp={(e) => {
          if (!drag.current) return;
          // 判定は React の state ではなく、離した瞬間のイベント座標から行う（速いスワイプでも最終位置を取りこぼさない）
          const d = e.clientX - drag.current.x;
          drag.current = null;
          if (Math.abs(d) > 8) suppressClick.current = true;
          if (isCardSwipe(d)) skip();
          else setDx(0);
        }}
        onPointerCancel={() => {
          drag.current = null;
          setDx(0);
        }}
        style={{ transform: `translateX(${dx}px) rotate(${dx / 30}deg)` }}
        className="card flex min-h-72 flex-1 touch-pan-y select-none flex-col items-center justify-center gap-3 p-6 text-center"
      >
        <span className="text-xs text-slate-600 dark:text-slate-400">
          {fieldsFor(settings?.unit === 'lit' ? 'lit' : undefined)[cardFieldFor(card, settings?.unit)].short}・{card.kind === 'term' ? '用語' : '数字・公式'}
        </span>
        {!flipped ? (
          <span className={reversed ? 'text-xl font-bold leading-relaxed' : 'text-2xl font-bold leading-relaxed'}>{sides?.prompt}</span>
        ) : (
          <span className="text-lg leading-relaxed">{sides?.answer}</span>
        )}
        <span className="text-xs text-slate-400">{flipped ? '' : 'タップで答えを表示'}</span>
        {flipped && <ReviewBadge status={card.reviewStatus} />}
      </button>
      <div className="grid grid-cols-3 gap-2 pb-[env(safe-area-inset-bottom)]">
        <button className="btn border-2 border-rose-300 text-rose-700 dark:text-rose-300" onClick={() => rate('again')}>
          覚えていない
        </button>
        <button className="btn border-2 border-amber-300 text-amber-700 dark:text-amber-300" onClick={() => rate('hard')}>
          曖昧
        </button>
        <button className="btn border-2 border-emerald-300 text-emerald-700 dark:text-emerald-300" onClick={() => rate('good')}>
          覚えた
        </button>
      </div>
      <p className="-mt-2 text-center text-xs text-slate-400">キー操作：← 覚えていない／↓ 曖昧／→ 覚えた</p>
    </div>
  );
}
