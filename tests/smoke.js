/*
 * ELP 自動チェック（回帰テスト）
 *   使い方:  node tests/smoke.js   （playwright が必要: npm i playwright && npx playwright install chromium）
 *   GitHub Actions でも main への push / PR のたびに実行される（.github/workflows/check.yml）
 *
 * 1. 全HTMLのスクリプト構文チェック（node --check 相当）
 * 2. 全ページをブラウザで開き、読み込み時にエラーが出ないこと
 * 3. index.html のカード ⇔ 教材ファイルの対応（リンク切れ・カードなし）
 * 4. 個別の回帰テスト（過去に起きた不具合が再発していないこと）
 *
 * 不具合を直したら、REGRESSIONS に「再発したら失敗するテスト」を1つ追加すること。
 */
const fs = require("fs");
const path = require("path");
const vm = require("vm");
const { chromium } = require("playwright");

const ROOT = path.resolve(__dirname, "..");
const pages = fs.readdirSync(ROOT).filter((f) => f.endsWith(".html")).sort();
const failures = [];
const fail = (msg) => { failures.push(msg); console.log("  ✗ " + msg); };
const ok = (msg) => console.log("  ✓ " + msg);
const url = (f) => "file://" + path.join(ROOT, f);

/* ---------- 個別の回帰テスト ---------- */
const REGRESSIONS = [
  {
    name: "読解トレジャーハント: 学年→レベルの順に選んでもスタートでき、結果画面まで進める（中1〜中3 × Short/Medium/Long）",
    file: "du-jie-toreziyahanto.html",
    async run(page) {
      for (const g of ["0", "1", "2"]) {
        for (const lv of ["1", "2", "3"]) {
          await page.goto(url(this.file));
          await page.click(`[data-grade="${g}"]`);
          await page.click(`[data-level="${lv}"]`);
          await page.click("#btnStart");
          if (!(await page.locator("#screenGame:not(.hidden)").count())) {
            throw new Error(`中${+g + 1} / level ${lv}: スタートしても問題画面にならない`);
          }
          for (let n = 0; n < 60 && !(await page.locator("#screenResult:not(.hidden)").count()); n++) {
            const ans = await page.evaluate(() => STORIES[current.qi].answer);
            await page.locator("#choices .choice").nth(n === 0 ? (ans + 1) % 4 : ans).click(); // 1問目はわざと間違えて復習問題も通す
            await page.click("#btnNext");
          }
          if (!(await page.locator("#screenResult:not(.hidden)").count())) {
            throw new Error(`中${+g + 1} / level ${lv}: 結果画面まで進めない`);
          }
        }
      }
    },
  },
];

(async () => {
  /* 1. 構文チェック */
  console.log("1) スクリプト構文チェック");
  for (const f of pages) {
    const src = fs.readFileSync(path.join(ROOT, f), "utf8");
    const re = /<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/gi;
    let m, i = 0, bad = 0;
    while ((m = re.exec(src))) {
      i++;
      try { new vm.Script(m[1], { filename: `${f}#script${i}` }); }
      catch (e) { bad++; fail(`${f} script${i}: ${e.message}`); }
    }
    if (!bad) ok(`${f} (${i} scripts)`);
  }

  const browser = await chromium.launch(process.env.https_proxy ? { proxy: { server: process.env.https_proxy } } : {});
  const ctx = await browser.newContext({ ignoreHTTPSErrors: !!process.env.https_proxy });
  /* CLAUDE.md で許可している読み込み先（CDN）だけ通し、それ以外の外部通信は止める（ログ送信など） */
  const ALLOWED = /^https:\/\/(cdn\.tailwindcss\.com|fonts\.googleapis\.com|fonts\.gstatic\.com|cdnjs\.cloudflare\.com|use\.fontawesome\.com|kit\.fontawesome\.com|ka-f\.fontawesome\.com)\//;
  await ctx.route(/^https?:\/\//, (r) => (ALLOWED.test(r.request().url()) ? r.continue() : r.abort()));
  const warn = (msg) => console.log("  ! " + msg);

  /* 2. 読み込みエラー */
  console.log("2) 全ページの読み込み");
  for (const f of pages) {
    const page = await ctx.newPage();
    const errs = [], cdnDown = [];
    page.on("pageerror", (e) => errs.push(e.message));
    page.on("requestfailed", (r) => { if (ALLOWED.test(r.url())) cdnDown.push(new URL(r.url()).host); });
    await page.goto(url(f));
    await page.waitForTimeout(500);
    if (!errs.length) ok(f);
    else if (cdnDown.length) warn(`${f}: CDN（${[...new Set(cdnDown)].join(", ")}）に接続できないため判定できず: ${errs.join(" / ")}`);
    else fail(`${f}: ${errs.join(" / ")}`);
    await page.close();
  }

  /* 3. ポータルのカードとファイルの対応 */
  console.log("3) ポータルのカード ⇔ 教材ファイル");
  {
    const page = await ctx.newPage();
    await page.goto(url("index.html"));
    const urls = await page.evaluate(() => (typeof MATERIALS !== "undefined" ? MATERIALS.map((m) => m.url) : null));
    if (!urls) fail("index.html: MATERIALS が見つからない");
    else {
      const files = pages.filter((f) => f !== "index.html");
      urls.filter((u) => !files.includes(u)).forEach((u) => fail(`カードのリンク先が存在しない: ${u}`));
      files.filter((f) => !urls.includes(f)).forEach((f) => fail(`カードがない教材: ${f}`));
      if (urls.every((u) => files.includes(u)) && files.every((f) => urls.includes(f))) ok(`カード ${urls.length} 枚 / 教材 ${files.length} 本 一致`);
    }
    await page.close();
  }

  /* 4. 回帰テスト */
  console.log("4) 回帰テスト");
  for (const t of REGRESSIONS) {
    const page = await ctx.newPage();
    const errs = [];
    page.on("pageerror", (e) => errs.push(e.message));
    try {
      await t.run(page);
      errs.length ? fail(`${t.name}: ${errs.join(" / ")}`) : ok(t.name);
    } catch (e) {
      fail(`${t.name}: ${e.message.split("\n")[0]}${errs.length ? " / " + errs.join(" / ") : ""}`);
    }
    await page.close();
  }

  await browser.close();
  console.log(failures.length ? `\n失敗 ${failures.length} 件` : "\nすべて合格");
  process.exit(failures.length ? 1 : 0);
})();
