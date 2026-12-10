# TEST RESULTS（2026-10-28）

## 2026-11-04 夜（外部監査ラウンド2・ローカル実行）
- 開始時（75be9e4）：npm ci／tsc OK／Vitest 13ファイル 151件／build OK（precache 362件・15,058.09 KiB）／Playwright 142件（iPhone 13 相当＋desktop、4.3分）。
- 修正後：tsc OK／Vitest **14ファイル 169件**／build OK（precache 362件・約15,062 KiB）／Playwright **150件**（4.0分）。追加の内訳は `docs/audit/EXTERNAL_AUDIT_CLAUDE_ROUND2.md` F 節。
- 教材：`check_batch.py j08 j11`（オンライン）引用88件の不一致 0。`npm audit --omit=dev` 0件（開発用に moderate 3系統、R2-L05）。
- 未実施：実機 iPhone Safari・VoiceOver・公開URLでの手動操作。

## 2026-11-04 夕（外部監査の残件 EXT-H01・M08・M12・M13）
GitHub Actions 上で実行（ローカルは npm レジストリに接続できないため不可）。
- PR #30（#28・#29 を含む）の CI：tsc OK／Vitest 13ファイル **151件合格**（+1 changed 問題の出題停止、+1 全用語の example）／build OK（precache 362件・15,058.09 KiB）／Playwright **142件合格**（+ e2e/guide.spec.ts 2件×iPhone・desktop）。
- Content verify（教材変更 PR のオンライン再照合）：PR #27 で引用の不一致 0・生成物一致。#28・#29 の結果は docs/audit/EXTERNAL_AUDIT_CLAUDE.md E3 節。
- データ：選択肢の長さが正答の手掛かりになる問題 262/825（31.8%、上限 0.32）、40%超のバッチ 0。
実行したものだけを記載する。未実施は末尾に明記。

| 種別 | 結果 |
|---|---|
| tsc -b --noEmit | エラーなし |
| Vitest（10ファイル） | 123 passed |
| vite build（PWAプリキャッシュ404件・約17.2MB） | 成功 |
| Playwright iPhone+desktop 全件（a11y含む） | 106 passed（2.5分） |
| npm audit --omit=dev | 脆弱性 0 |

## Playwright（本日追加分）
- `e2e/challenge.spec.ts`：95%チャレンジ（保証しない旨の表示／高難度モード開始→オリジナル表示／初見の正答率が記録・表示／a11y light・dark）
- `e2e/security.spec.ts`：meta CSP 導入後のCSP違反なし、外部ホストへの通信なし
- `e2e/responsive.spec.ts`：幅320/375/768pxで16画面に横スクロールなし
- 既存の `answerCurrent` を複数小問（語群補充：全解答欄＋「解答する」）に対応。**初回実行で「100問ノック」が4分タイムアウトした実バグではなくテスト側の不備**（学科の非四択が混入した）。修正後、同テストを連続2回実行して合格。

## 計測（vite preview・開発機・CPUスロットリング4倍はiPhone相当の目安）
- 起動（ホームの主ボタン表示まで）：desktop 約0.29秒／CPU4倍 約0.70秒、読み込みファイル61件、JSヒープ約11MB
- 問題データ（起動時に全セット読み込み）：生1.9MB／gzip約0.3MB。解説データ(約2.2MB)は遅延読み込み
- ※ネットワーク遅延は含まない。実機（iPhone Safari）・公開URL上の計測は未実施

## データ検証（Vitest内）
FP2オリジナル579問：スキーマ適合・ID一意・全四択に4肢の解説・解説verified・正答位置均衡・非四択の形式要件。

## 未実施・限界
実機iPhone確認、Lighthouse再計測（前回: Performance 84〜85 / A11y 100 / BP 100 / SEO 100）、スクリーンリーダー等の手動a11y確認、公開URL上の動作確認（PRマージ後に実施）。

## 2026-10-28（引き継ぎ再開後に再実行）
tsc エラーなし／Vitest 133 passed（11ファイル）／Playwright 110 passed（iPhone+desktop、a11y・横スクロール含む）。用語リンクの追加分（termlink 単体10・e2e 2×2）を含む。Playwright の Chromium は `/opt/pw-browsers/chromium-1243/chrome-linux64/chrome`。

## 2026-10-28（用語集拡充・法改正追加後）
tsc OK／Vitest 133 passed／build OK／Playwright 110 passed。未実施：実機iPhone、Lighthouse再計測、手動a11y、公開URL確認。

## 2026-11-04（Claude Code 側外部監査・PR #26）
CI（GitHub Actions）で検証：tsc OK／Vitest 148 passed（13ファイル）／build OK（precache 362件・14,981.43 KiB）／Playwright 138 passed（iPhone＋desktop、横スクロール検査を 320〜1920px の8幅に拡大）。本セッションは npm レジストリに接続できずローカル実行は不可。実機・公開URLのブラウザ操作は未実施。詳細は `docs/audit/EXTERNAL_AUDIT_CLAUDE.md`。

## 2026-12-02（共通要件の横展開）
tsc OK／Vitest 194 passed（19ファイル。変更前189＋新規SRSテスト5）／build OK。Playwright 実操作（375px、vite preview）：新規・変更点の検証スクリプト31項目すべて合格（R1初期ランダム、R2単一欄・複数欄の即時判定と数値ボタンの維持、R5演習の中断→リロード→再開、R6結果チップと件数一致、R7単語帳の評価前進・☆・中断再開・完了後の導線消滅、R8用語集レベルフィルタ/バッジ/☆、R9単語帳結果30件の定義付き行、R10戻る/進む・検索で履歴が増えないこと、模試・設定の回帰、pageerror 0）。既存 e2e は対象を抜粋実行：app.spec の初回起動・用語検索と暗記カード・複数数値欄・要点まとめPDF、glossary2、round2 の数値以外は合格。round2「数値の解答欄を空にすると」は直接ディープリンク時のコンテンツ読込が本環境では約10秒かかり expect の5秒に間に合わない事象（手動確認では正常表示・同一ページの app.spec 側テストは合格）で、変更前から起こりうる環境要因と判断。未実施：実機iPhone、公開URL確認（配信は親エージェント側で実施）。

## 2026-12-10（追加要件 N1〜N11 の展開）
tsc OK／Vitest 205 passed（21ファイル。変更前194＋新規11：複数選択フィルタ5＋バイアスゲート6）／build OK。check_batch（a01・a02・b01・b02・c02・d01・e02・j01）引用1,208件・不一致0・取得失敗0。Playwright 実操作（375px、vite preview）：演習設定で「未回答の問題」「ブックマーク」を同時選択でき両チップが押下状態を維持、「すべて」は非押下、開始したセッションのタイトルに「未回答の問題＋ブックマーク」と表示、pageerror 0。既存 e2e は app.spec（iPhone）を実行：18件中17件合格、「オフラインでも起動・演習できる」は並列実行時に環境の読込遅延でタイムアウトしたが、単独再実行で合格（24.6s。今回の変更と無関係の環境要因）。未実施：実機iPhone、公開URL確認（配信は統括側で実施）。
