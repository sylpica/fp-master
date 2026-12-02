import { useMemo, useState } from 'react';
import { Link, useLocation, useParams } from 'react-router';
import { useLiveQuery } from 'dexie-react-hooks';
import { useContent } from '../content/store';
import { db } from '../db/db';
import { contentGradeOfUnit, fieldIdsFor, fieldsFor } from '../domain/exam';
import type { ContentGrade, FieldId, Term } from '../domain/types';
import { useSettings } from '../state/settings';
import { openSummaryPdf } from '../lib/summaryPdf';
import { PageTitle } from '../ui/Layout';
import { Empty, FieldBadge, ReviewBadge, Tex, questionLabel } from '../ui/common';
import { TermPopupProvider, TermText, toFullWidth } from '../ui/TermText';

const KANA_ROWS = ['あ', 'か', 'さ', 'た', 'な', 'は', 'ま', 'や', 'ら', 'わ'];
const ROW_RANGES: [string, string][] = [
  ['ぁ', 'お'],
  ['か', 'ご'],
  ['さ', 'ぞ'],
  ['た', 'ど'],
  ['な', 'の'],
  ['は', 'ぽ'],
  ['ま', 'も'],
  ['ゃ', 'よ'],
  ['ら', 'ろ'],
  ['ゎ', 'ん'],
];
function kanaRow(reading: string): string {
  const c = reading[0] ?? '';
  const i = ROW_RANGES.findIndex(([a, b]) => c >= a && c <= b);
  return i >= 0 ? KANA_ROWS[i]! : '英数';
}

type Sort = 'kana' | 'field' | 'importance';

/** カタカナをひらがなにそろえる（読み検索の表記ゆれ吸収） */
function kataToHira(s: string): string {
  return s.replace(/[ァ-ヶ]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0x60));
}

export async function setTermState(termId: string, patch: { favorite?: boolean; learned?: boolean }) {
  const cur = await db.termState.get(termId);
  await db.termState.put({ termId, favorite: false, learned: false, ...cur, ...patch, updatedAt: new Date().toISOString() });
}

export function GlossaryPage() {
  return (
    <TermPopupProvider>
      <div className="space-y-4">
        <SummaryPdfButtons />
        <GlossaryList />
      </div>
    </TermPopupProvider>
  );
}

/** 要点まとめPDFを開くボタン（同梱PDFは用語データと無関係に開けるため、コンテンツ読込の完了を待たずに表示する） */
function SummaryPdfButtons() {
  const settings = useSettings();
  return (
    <>
      <PageTitle>用語集</PageTitle>
      {settings?.unit === 'lit' ? (
        <div className="flex flex-wrap gap-2">
          <button className="chip" onClick={() => void openSummaryPdf('lit')}>金融リテラシー検定 要点まとめPDFを開く</button>
        </div>
      ) : (
        <div className="flex flex-wrap gap-2">
          <button className="chip" onClick={() => void openSummaryPdf(2)}>2級 要点まとめPDFを開く</button>
          <button className="chip" onClick={() => void openSummaryPdf(3)}>3級 要点まとめPDFを開く</button>
        </div>
      )}
    </>
  );
}

/** 単語帳の自己評価（カードの直近の解答から用語単位に集約。2026-12-02 共通要件 R8） */
type TermLevel = 'known' | 'fuzzy' | 'unknown' | 'none';
const LEVEL_LABEL: Record<TermLevel, string> = { known: '覚えた', fuzzy: '曖昧', unknown: '覚えていない', none: '未評価' };
const LEVEL_CLASS: Record<TermLevel, string> = {
  known: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/50 dark:text-emerald-200',
  fuzzy: 'bg-amber-100 text-amber-800 dark:bg-amber-900/50 dark:text-amber-200',
  unknown: 'bg-rose-100 text-rose-800 dark:bg-rose-900/50 dark:text-rose-200',
  none: 'bg-slate-200 text-slate-700 dark:bg-slate-700 dark:text-slate-200',
};

function GlossaryList() {
  const { terms, cards } = useContent();
  const settings = useSettings();
  const states = useLiveQuery(() => db.termState.toArray(), []);
  const cardAttempts = useLiveQuery(() => db.attempts.where('itemKind').equals('card').toArray(), []);
  const [q, setQ] = useState('');
  const [sort, setSort] = useState<Sort>('kana');
  const [field, setField] = useState<FieldId | ''>('');
  const [only, setOnly] = useState<'' | 'fav' | 'unlearned'>('');
  const [level, setLevel] = useState<'' | TermLevel>('');
  const [imp, setImp] = useState<'' | 1 | 2 | 3>('');
  const [gradeFilter, setGradeFilter] = useState<'' | ContentGrade>('');
  const st = useMemo(() => new Map(states?.map((s) => [s.termId, s])), [states]);
  // 用語ごとの自己評価レベル：紐づくカードのうち最も新しい解答で決める（単語帳と共通の記録を使う）
  const levelByTerm = useMemo(() => {
    const termOfCard = new Map(cards.filter((c) => c.termId).map((c) => [c.id, c.termId!]));
    const latest = new Map<string, { id: number; level: TermLevel }>();
    for (const a of cardAttempts ?? []) {
      const tid = termOfCard.get(a.itemId);
      if (!tid) continue;
      const lv: TermLevel = !a.correct ? 'unknown' : a.unsure ? 'fuzzy' : 'known';
      const aid = a.id ?? 0;
      if (aid >= (latest.get(tid)?.id ?? -1)) latest.set(tid, { id: aid, level: lv });
    }
    return new Map([...latest].map(([tid, v]) => [tid, v.level]));
  }, [cardAttempts, cards]);
  const levelOf = (t: Term): TermLevel => levelByTerm.get(t.id) ?? 'none';
  // 表示範囲（級または金融リテラシー検定）。lit の範囲では分野も lit の対応で解決する
  const scope: ContentGrade | undefined = gradeFilter || (settings ? contentGradeOfUnit(settings.unit) : undefined);
  const scopeExam = scope === 'lit' ? ('lit' as const) : undefined;
  // 範囲を切り替えたとき、対象外の分野（例：FPのF）の選択が残らないようにする
  if (field && !fieldIdsFor(scopeExam).includes(field)) setField('');
  const effField = (t: Term): FieldId => (scope === 'lit' ? (t.litField ?? t.field) : t.field);
  const list = useMemo(() => {
    const grade = scope;
    const norm = q.trim();
    const normK = kataToHira(norm);
    return terms
      .filter((t) => !grade || t.grades.includes(grade))
      .filter((t) => !field || effField(t) === field)
      .filter((t) => !imp || t.importance === imp)
      .filter((t) => !level || levelOf(t) === level)
      .filter((t) => (only === 'fav' ? st.get(t.id)?.favorite : only === 'unlearned' ? !st.get(t.id)?.learned : true))
      .filter(
        (t) =>
          !norm ||
          [t.name, t.reading, t.short, ...(t.aliases ?? [])].some(
            (s) => s.includes(norm) || s.includes(toFullWidth(norm)) || s.toLowerCase().includes(norm.toLowerCase()) || kataToHira(s).includes(normK),
          ),
      )
      .sort((a, b) =>
        sort === 'kana'
          ? a.reading.localeCompare(b.reading, 'ja')
          : sort === 'field'
            ? effField(a).localeCompare(effField(b)) || a.reading.localeCompare(b.reading, 'ja')
            : b.importance - a.importance || a.reading.localeCompare(b.reading, 'ja'),
      );
    // effField は scope（gradeFilter と設定）から決まるため、依存には scope を含める
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [terms, scope, field, only, q, sort, st, imp, level, levelByTerm]);

  const groups = useMemo(() => {
    const m = new Map<string, Term[]>();
    for (const t of list) {
      const k = sort === 'kana' ? kanaRow(t.reading) : sort === 'field' ? fieldsFor(scopeExam)[effField(t)].name : `重要度 ${'★'.repeat(t.importance)}`;
      m.set(k, [...(m.get(k) ?? []), t]);
    }
    return [...m.entries()];
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [list, sort, scope]);

  return (
    <>
      <p className="-mt-3 text-sm text-slate-600 dark:text-slate-400">
        {list.length}語（{scope === 'lit' ? '金融リテラシー検定の範囲' : `${scope ?? ''}級の範囲`}）
      </p>
      <input className="input" type="search" placeholder="用語・読み・説明で検索" value={q} onChange={(e) => setQ(e.target.value)} aria-label="用語を検索" />
      <div className="flex flex-wrap gap-2">
        {(['kana', 'field', 'importance'] as const).map((s) => (
          <button key={s} className={`chip ${sort === s ? 'chip-on' : ''}`} onClick={() => setSort(s)} aria-pressed={sort === s}>
            {{ kana: '五十音順', field: '分野別', importance: '重要度順' }[s]}
          </button>
        ))}
        <select className="chip bg-transparent" value={field} onChange={(e) => setField(e.target.value as FieldId | '')} aria-label="分野で絞り込み">
          <option value="">全分野</option>
          {fieldIdsFor(scopeExam).map((f) => (
            <option key={f} value={f}>
              {fieldsFor(scopeExam)[f].short}
            </option>
          ))}
        </select>
        <select className="chip bg-transparent" value={imp} onChange={(e) => setImp(e.target.value === '' ? '' : (Number(e.target.value) as 1 | 2 | 3))} aria-label="重要度で絞り込み">
          <option value="">重要度すべて</option>
          <option value={3}>★★★のみ</option>
          <option value={2}>★★のみ</option>
          <option value={1}>★のみ</option>
        </select>
        <select
          className="chip bg-transparent"
          value={gradeFilter === '' ? '' : String(gradeFilter)}
          onChange={(e) => setGradeFilter(e.target.value === '' ? '' : e.target.value === 'lit' ? 'lit' : (Number(e.target.value) as 2 | 3))}
          aria-label="範囲で絞り込み"
        >
          <option value="">範囲：設定に連動</option>
          <option value={2}>2級の範囲</option>
          <option value={3}>3級の範囲</option>
          <option value="lit">金融リテラシー検定の範囲</option>
        </select>
        <button className={`chip ${only === 'fav' ? 'chip-on' : ''}`} onClick={() => setOnly(only === 'fav' ? '' : 'fav')}>
          ★お気に入り
        </button>
        <button className={`chip ${only === 'unlearned' ? 'chip-on' : ''}`} onClick={() => setOnly(only === 'unlearned' ? '' : 'unlearned')}>
          未学習
        </button>
        {(['known', 'fuzzy', 'unknown', 'none'] as const).map((lv) => (
          <button key={lv} className={`chip ${level === lv ? 'chip-on' : ''}`} onClick={() => setLevel(level === lv ? '' : lv)} aria-pressed={level === lv}>
            {LEVEL_LABEL[lv]}
          </button>
        ))}
      </div>
      {list.length === 0 && <Empty>該当する用語がありません。</Empty>}
      {groups.map(([g, ts]) => (
        <section key={g}>
          <h2 className="label mb-1">{g}</h2>
          {q.trim() || level ? (
            // 検索中・自己評価で絞り込み中は、定義と自己評価レベル・お気に入り切替を行形式で表示する
            <ul className="card divide-y divide-slate-100 p-0 dark:divide-slate-800">
              {ts.map((t) => (
                <li key={t.id} className="flex items-center gap-1 px-4 py-2">
                  <Link to={`/glossary/${t.id}`} className="block min-h-12 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-semibold">{t.name}</span>
                      <span className={`badge ${LEVEL_CLASS[levelOf(t)]}`}>{LEVEL_LABEL[levelOf(t)]}</span>
                      {st.get(t.id)?.learned && <span className="badge bg-emerald-100 text-emerald-800">学習済み</span>}
                    </div>
                    <p className="text-sm text-slate-600 dark:text-slate-400">{t.short}</p>
                  </Link>
                  <button
                    type="button"
                    className={`chip shrink-0 ${st.get(t.id)?.favorite ? 'chip-on' : ''}`}
                    aria-pressed={!!st.get(t.id)?.favorite}
                    aria-label={`${t.name}のお気に入り切替`}
                    onClick={() => void setTermState(t.id, { favorite: !st.get(t.id)?.favorite })}
                  >
                    ★
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            // 一覧は索引として用語名だけを並べ、スクロール量を抑える（定義は用語の画面で読む）
            <ul className="flex flex-wrap gap-2">
              {ts.map((t) => (
                <li key={t.id}>
                  <Link to={`/glossary/${t.id}`} className="chip bg-white dark:bg-slate-900">
                    {t.name}
                    {st.get(t.id)?.favorite && <span aria-label="お気に入り">★</span>}
                    {st.get(t.id)?.learned && <span aria-label="学習済み" className="text-emerald-700 dark:text-emerald-300">✓</span>}
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>
      ))}
    </>
  );
}

export function TermPage() {
  const { id } = useParams();
  const loc = useLocation();
  const from = (loc.state as { from?: string } | null)?.from;
  const { termById, questions } = useContent();
  const settings = useSettings();
  const t = termById.get(id ?? '');
  const state = useLiveQuery(() => db.termState.get(id ?? ''), [id]);
  const related = useMemo(() => {
    if (!t) return [];
    const names = [t.name.replace(/（.*?）/g, ''), ...(t.aliases ?? [])].flatMap((n) => [n, toFullWidth(n)]).filter((n) => n.length >= 2);
    return questions
      .filter((q) => q.status === 'verified' && (q.terms?.includes(t.id) || names.some((n) => q.stem.includes(n))))
      .slice(0, 10);
  }, [t, questions]);
  if (!t) return <Empty>用語が見つかりません。</Empty>;
  return (
    <TermPopupProvider>
      <article className="space-y-4">
        {from && (
          <Link to={from} className="btn-secondary w-full">
            ← 元の問題に戻る
          </Link>
        )}
        <div>
          <div className="mb-1 flex flex-wrap items-center gap-2 text-sm text-slate-600 dark:text-slate-400">
            <FieldBadge field={settings?.unit === 'lit' ? (t.litField ?? t.field) : t.field} exam={settings?.unit === 'lit' ? 'lit' : undefined} />
            <span>{t.grades.map((g) => (g === 'lit' ? '金融リテラシー検定' : `${g}級`)).join('・')}</span>
            <span>重要度 {'★'.repeat(t.importance)}</span>
            <ReviewBadge status={t.reviewStatus} />
          </div>
          <h1 className="text-2xl font-bold">{t.name}</h1>
          <p className="text-sm text-slate-600 dark:text-slate-400">{t.reading}</p>
        </div>
        <p className="card text-lg leading-relaxed">{t.short}</p>
        <section className="space-y-2">
          <h2 className="label">詳しく</h2>
          <p className="leading-relaxed">
            <TermText text={t.detail} />
          </p>
          {t.example && (
            <p className="rounded-xl bg-slate-100 p-3 text-sm dark:bg-slate-800">
              <b>例：</b>
              {t.example}
            </p>
          )}
          {t.system && <p className="text-sm">関連する制度・法令：{t.system}</p>}
          {t.formula && (
            <div>
              <h3 className="label">{t.formula.name}</h3>
              <Tex tex={t.formula.tex} block />
            </div>
          )}
        </section>
        {t.facts && t.facts.length > 0 && (
          <section>
            <h2 className="label mb-1">重要な数字・適用条件</h2>
            <ul className="card list-disc space-y-1 py-3 pl-9 pr-4 text-sm leading-relaxed">
              {t.facts.map((f) => (
                <li key={f}>{f}</li>
              ))}
            </ul>
          </section>
        )}
        {t.cautions && t.cautions.length > 0 && (
          <section>
            <h2 className="label mb-1">例外・注意点</h2>
            <ul className="card list-disc space-y-1 py-3 pl-9 pr-4 text-sm leading-relaxed">
              {t.cautions.map((c) => (
                <li key={c}>{c}</li>
              ))}
            </ul>
          </section>
        )}
        {t.compare && t.compare.length > 0 && (
          <section>
            <h2 className="label mb-1">類似用語との違い</h2>
            <ul className="card list-disc space-y-1 py-3 pl-9 pr-4 text-sm leading-relaxed">
              {t.compare.map((c) => (
                <li key={c}>{c}</li>
              ))}
            </ul>
          </section>
        )}
        <div className="flex gap-2">
          <button className={`chip ${state?.favorite ? 'chip-on' : ''}`} onClick={() => setTermState(t.id, { favorite: !state?.favorite })} aria-pressed={!!state?.favorite}>
            ★ お気に入り
          </button>
          <button className={`chip ${state?.learned ? 'chip-on' : ''}`} onClick={() => setTermState(t.id, { learned: !state?.learned })} aria-pressed={!!state?.learned}>
            ✓ 学習済み
          </button>
          <Link className="chip" to={`/cards/run?term=${t.id}`}>
            暗記カード
          </Link>
        </div>
        {t.related.length > 0 && (
          <section>
            <h2 className="label mb-2">関連用語</h2>
            <div className="flex flex-wrap gap-2">
              {t.related.map((r) => (
                <Link key={r} className="chip" to={`/glossary/${r}`}>
                  {termById.get(r)?.name ?? r}
                </Link>
              ))}
            </div>
          </section>
        )}
        {related.length > 0 && (
          <section>
            <h2 className="label mb-2">関連する問題</h2>
            <ul className="card divide-y divide-slate-100 p-0 dark:divide-slate-800">
              {related.map((q) => (
                <li key={q.id}>
                  <Link to={`/q/${q.id}`} className="block px-4 py-3 text-sm">
                    {questionLabel(q)}
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        )}
        <section className="text-xs text-slate-600 dark:text-slate-400">
          <h2 className="font-semibold">根拠資料（確認日 {t.checkedAt}{t.lawBaseDate ? `・法令基準日 ${t.lawBaseDate}` : ''}）</h2>
          <ul>
            {t.sources.map((s) => (
              <li key={s.url}>
                <a href={s.url} target="_blank" rel="noreferrer" className="underline">
                  {s.title}
                </a>
              </li>
            ))}
          </ul>
          {t.reviewStatus === 'draft' && <p className="mt-1">この用語の説明は、根拠資料の引用照合が完了していません。学習の参考にとどめ、出典で確認してください。</p>}
        </section>
      </article>
    </TermPopupProvider>
  );
}
