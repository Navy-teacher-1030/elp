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
const kitApps = require("./kit-apps.js");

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
  {
    name: "聞き分けバトル: 解説は「つぎへ」を押すまで消えない／やめた後に音声が鳴らない／クリアか3回挑戦で宝箱が開く",
    file: "wen-kifen-kebatoru.html",
    async run(page) {
      await page.addInitScript(() => {
        window.__said = [];
        Object.defineProperty(window, "speechSynthesis", { configurable: true, value: { speak: (u) => __said.push(u.text), cancel() {}, getVoices: () => [] } });
      });
      await page.goto(url(this.file));
      await page.evaluate(() => localStorage.removeItem("kikiwakeBattleTips"));
      await page.reload();
      const answer = (good) => page.evaluate((good) => {
        const q = state.queue[state.qi], right = q.mode === "sentence" ? targetSentence(q) : targetWord(q);
        [...document.querySelectorAll(".choice-btn")].find((b) => (b.textContent === right) === good).click();
      }, good);
      const play = async (good) => {
        for (let n = 0; n < 40 && !(await page.isVisible("#screen-result")); n++) {
          await answer(good);
          if ((await page.isVisible("#mimic")) !== good) throw new Error("「まねして言ってみよう」は正解のときだけ出るはず");
          await page.click("#btn-next");
        }
        if (!(await page.isVisible("#screen-result"))) throw new Error("結果画面まで進めない");
      };

      // 全ペアに解説があり、差し込み忘れがないこと。live は単語だけで出題しないこと
      const bad = await page.evaluate(() => {
        const ng = PAIRS.filter((p) => { const c = contrastOf(p); return !c || /[{}]/.test(c.why + c.point) || !c.point.includes(p.a) || !c.point.includes(p.b); }).map((p) => p.a + "/" + p.b);
        for (let i = 0; i < 200; i++) { newGame(1); if (state.queue.some((q) => q.pair.a === "live" && q.mode === "word")) { ng.push("live が単語だけで出題される"); break; } }
        return ng;
      });
      if (bad.length) throw new Error("解説・出題の不備: " + bad.join(", "));

      for (const good of [true, false]) {
        await page.click("#btn-start");
        await answer(good);
        await page.waitForTimeout(2600);
        if (!(await page.isVisible("#feedback")) || (await page.evaluate(() => state.qi)) !== 0) throw new Error("解説が自動で消えた");
        await page.click("#btn-quit");
      }
      await page.click("#btn-start");
      await answer(true);
      await page.click("#btn-next");
      await page.click("#btn-quit");
      const said = await page.evaluate(() => __said.length);
      await page.waitForTimeout(1300);
      if ((await page.evaluate(() => __said.length)) !== said) throw new Error("やめた後に音声が鳴った");
      if (await page.isVisible("#tips-card")) throw new Error("宝箱を開ける前にコツが見えている");

      for (let i = 1; i <= 3; i++) {
        await page.click("#btn-start");
        await play(false);
        if ((await page.isVisible("#chest-box")) !== (i === 3)) throw new Error(`ゲームオーバー${i}回目の宝箱の表示がちがう`);
        await page.click("#btn-tostart");
      }
      await page.reload();
      if (!(await page.isVisible("#tips-card"))) throw new Error("開けたコツを見返せない");
      await page.evaluate(() => localStorage.removeItem("kikiwakeBattleTips"));
      // クリアするたびにコツが1つずつ順に開き、全部開けたら宝箱は出ない
      const total = await page.evaluate(() => TIPS.length), seen = new Set();
      for (let i = 0; i <= total; i++) {
        await page.reload();
        await page.click(`[data-grade="${(i % 3) + 1}"]`);
        await page.click("#btn-start");
        await play(true);
        if ((await page.isVisible("#chest-box")) !== (i < total)) throw new Error(`クリア${i + 1}回目の宝箱の表示がちがう`);
        if (i < total) seen.add(await page.textContent("#chest-tip-title"));
        if (await page.isVisible("#chest-wait")) throw new Error("クリアしたのに「あと○回」が出ている");
      }
      if (seen.size !== total || (await page.locator("#tips-list li").count()) !== total) throw new Error("コツが1つずつ全部は開かない");
    },
  },
  {
    name: "文法4択バトル: 問題データが正しい／3問後に復習が出て、最後まで進むと初回正解数が合う",
    file: "bunpou-batoru.html",
    async run(page) {
      await page.goto(url(this.file));
      const bad = await page.evaluate(() => {
        const out = [], seen = {};
        UNITS.forEach((u) => {
          if (u.q.length !== 5 || !u.point || !u.why) out.push(u.name + ": 問題数か解説が足りない");
          u.q.forEach((q) => {
            if (q.s.split("___").length !== 2) out.push("空らんが1つでない: " + q.s);
            if (q.c.length !== 4 || new Set(q.c).size !== 4 || q.c.some((c) => !c)) out.push("選択肢が4つでない: " + q.s);
            if (!q.ja || !q.note || !/^[A-Z][\x20-\x7e—]*[.?!]$/.test(q.en)) out.push("文がおかしい: " + q.en);
            if (seen[q.en]) out.push("同じ文: " + q.en);
            seen[q.en] = 1;
          });
        });
        [1, 2, 3].forEach((g) => { for (let i = 0; i < 50; i++) { const m = pickMix(g); if (m.length !== 10 || new Set(m).size !== 10 || m.some((q) => q.unit.g !== g)) { out.push("10問の選び方がおかしい: 中" + g); break; } } });
        return out;
      });
      if (bad.length) throw new Error(bad.join(" / "));
      // 単元ごと（5問）: 1問目をまちがえ、3問後に復習が出ることを確かめて最後まで進む
      await page.click('.grade-btn[data-grade="3"]');
      await page.selectOption("#unit-select", { index: 1 });
      await page.click("#btn-start");
      const r = await page.evaluate(() => {
        const first = state.queue[0].item, log = [];
        for (let i = 0; i < 20 && !state.finished; i++) {
          const q = state.queue[state.qi], a = q.item.c[0];
          log.push(q.isReview && q.item === first ? "R" : ".");
          [...document.querySelectorAll("#choices .choice-btn")].find((b) => (b.textContent === a) === (i > 0)).click();
          document.getElementById("btn-next").click();
        }
        return log.join("") + " " + document.getElementById("result-first").textContent + "/" + document.getElementById("result-total").textContent;
      });
      if (r !== "....R. 4/5") throw new Error("進み方がおかしい: " + r);
      // 文法向けの2つを先に、5つのコツが1つずつ全部開く
      const tips = await page.evaluate(() => {
        localStorage.removeItem("elpTips:bunpou-batoru");
        return [1, 2, 3, 4, 5, 6].map(() => { ELPKit.chest(document.getElementById("screen-result"), true); const t = document.querySelector(".elpk-chest .elpk-tip"); return t ? t.textContent : ""; });
      });
      if (!/主語に指を置いて/.test(tips[0]) || !/自分の言葉で/.test(tips[1]) || new Set(tips.slice(0, 5)).size !== 5 || tips[4] === "" || tips[5] !== "") throw new Error("コツの開き方がおかしい: " + tips.join(" / "));
    },
  },
  {
    name: "現在進行形スナップ: 解説を読んでいる間は制限時間が止まる",
    file: "xian-zai-jin-xing-xing-sunatupu.html",
    async run(page) {
      await page.goto(url(this.file));
      await page.click("#startBtn");
      await page.waitForTimeout(600);
      await page.evaluate(() => { selectChoice(current._correctPos); fireShutter(); });
      const t = await page.evaluate(() => timeLeft);
      await page.waitForTimeout(1500);
      if ((await page.evaluate(() => timeLeft)) !== t) throw new Error("解説中に時間が減った");
    },
  },
  {
    name: "読解アドベンチャー: 全問に本文の根拠の文があり、答えたあとに表示される／解説中はタイムが止まる",
    file: "du-jie-adobentiya.html",
    async run(page) {
      await page.goto(url(this.file));
      const bad = await page.evaluate(() => [].concat(
        ...Object.values(QUEST).flat().map((s) => s.qs.filter((q) => !q.ev || !s.text.includes(q.ev)).map((q) => q.q)),
        ...Object.values(TF).flat().map((s) => s.stmts.filter((q) => !q.ev || !s.text.includes(q.ev)).map((q) => q.s))));
      if (bad.length) throw new Error("根拠の文が本文にない: " + bad.join(" / "));
      const shown = async (what) => {
        const r = await page.evaluate(() => [document.querySelector(".evidence span").textContent, (document.querySelector(".mini-passage mark") || {}).textContent]);
        if (!r[0] || r[0] !== r[1]) throw new Error(what + ": 根拠の文が出ない／本文に色がつかない");
      };
      for (const good of [true, false]) {
        await page.evaluate((good) => { startQuest(); questBegin(); questAnswer(Q.queue[0].choices.findIndex((c) => !!c.ok === good)); }, good);
        await shown("クエスト");
        await page.evaluate((good) => { startTF(); tfBegin(); tfAnswer(T.queue[0].t === good); }, good);
        await shown("○×");
      }
      const time = () => page.textContent("#tf-timer");
      const before = await time();
      await page.waitForTimeout(1600);
      await page.evaluate(() => tfNext());
      await page.waitForTimeout(300);
      if ((await time()) !== before) throw new Error("解説中にタイムが進んだ");
      await page.evaluate(() => { startCloze(); clozeAnswer(C.blanks[0]._opts.findIndex((o) => !o.ok)); });
      if (!(await page.isVisible("#c-fb .evidence"))) throw new Error("あなうめの完成文が出ない");
    },
  },
  {
    name: "読解ミステリー探偵: 復習でまたまちがえても、正解するまで出てくる（事件ファイル・証言のウソ発見）",
    file: "du-jie-misuteritan-zhen.html",
    async run(page) {
      await page.goto(url(this.file));
      const r = await page.evaluate(() => {
        const run = (start, get, answer, next) => {
          start();
          const first = get().queue[0], total = get().queue.length;
          const id = first.qi === undefined ? "si" : "qi";
          let wrong = 0, n = 0;
          // 最初の問題だけ3回まちがえ、ほかは正解する
          for (; n < 30 && get().pos < get().queue.length; n++) {
            const it = get().queue[get().pos], good = it[id] !== first[id] || wrong >= 3;
            if (!good) wrong++;
            answer(it, good);
            document.getElementById(next).click();
          }
          return [total, n, get().firstTryOk, get().reviewOk].join(",");
        };
        const btn = (sel, attr, ok, good) => [...document.querySelectorAll(sel)].find((b) => (ok(+b.getAttribute(attr))) === good).click();
        return [
          run(() => startCase(0), () => caseRun, (it, g) => btn("#play-area .choice", "data-choice", (i) => i === caseRun.data.questions[it.qi].answer, g), "q-next"),
          run(startLie, () => lieRun, (it, g) => btn("#play-area .stmt", "data-stmt", (i) => !!LIES[state.grade][it.si].statements[i].lie, g), "l-next"),
        ];
      });
      r.forEach((x) => { const [total, n, first, review] = x.split(",").map(Number); if (n !== total + 3 || first !== total - 1 || review !== 1) throw new Error("復習の回数か正解数が合わない: " + x); });
    },
  },
  {
    name: "5秒チラ見: 長い文が重なっても、答えの一覧がはみ出さない（画面3種類×200場面）",
    file: "gobyo-chirami.html",
    async run(page) {
      // 中の関数を取り出して、場面だけをたくさん作る
      const src = fs.readFileSync(path.join(ROOT, this.file), "utf8"), mark = "  function newPic() {";
      if (!src.includes(mark)) throw new Error("newPic が見つからない（テストを直してください）");
      for (const [width, height] of [[1366, 768], [1280, 720], [1024, 640]]) {
        await page.setViewportSize({ width, height });
        await page.setContent(src.replace(mark, "  window.T_ = { get S() { return S; }, compose, answers, nextFact, SCENES };\n" + mark));
        await page.click("#start");
        const cut = await page.evaluate(() => {
          const { S, compose, answers, nextFact, SCENES } = window.T_, l = document.getElementById("list");
          let max = 0;
          for (let i = 0; i < 200; i++) {
            S.mode = "rel"; S.scene = i % SCENES.length;
            Object.assign(S, compose(SCENES[S.scene], 6, "rel"));
            answers();
            while (S.shown < S.facts.length) nextFact(false);
            max = Math.max(max, l.scrollHeight - l.clientHeight);
          }
          return max;
        });
        if (cut > 1) throw new Error(`${width}×${height}: 答えの一覧が${cut}pxはみ出す`);
      }
    },
  },
  {
    name: "My Hero チャット: 職業を言わなければ What does he do? から聞く／職業に合った質問が続く／途中の単語で話題が変わらない",
    file: "my-hero-tiyatuto.html",
    async run(page) {
      await page.addInitScript(() => { window.tailwind = window.tailwind || {}; });   // CDNが読めない環境でも調べる
      await page.goto(url(this.file));
      const bad = await page.evaluate(() => {
        const out = [];
        const talk = (lines, grade) => {
          state.grade = grade || 1;
          restartChatSession(false);
          return lines.map((t) => {
            detectAndLockGender(t);
            if (state.lastAskedTopicId) state.askedTopics.push(state.lastAskedTopicId);
            state.messages.push({ role: "user", text: t });
            const m = generateContextAwareALTReply(t, ++state.turnCount);
            state.messages.push(m);
            return m.text.replace(/\[[\s\S]*/, "").trim();
          });
        };
        const job = () => (state.heroProfile.jobInfo || {}).id;
        const jobText = (id) => (JOBS.find((j) => j.id === id).q + "\n" + SPORT_QUESTIONS.baseball).trim().split("\n").map((l) => parseQuestion(l).id);
        const want = (ok, what) => { if (!ok) out.push(what); };
        if (!/name and the job/.test(state.messages[0].text)) out.push("最初のあいさつ");
        [1, 2, 3].forEach((g) => {
          let r = talk(["My hero is Ohtani Shohei.", "He is a baseball player.", "I like his songs and videos."], g);
          want(/What does he do\?$/.test(r[0]), "職業を聞かない: " + r[0]);
          want(!/What does he do\?/.test(r[1]) && job() === "athlete" && jobText("athlete").includes(state.lastAskedTopicId), "選手の質問: " + r[1]);
          want(state.heroProfile.category === "athlete", "途中の単語で種類が変わる");
          r = talk(["My hero is 大谷翔平 He is a baseball player"], g);
          want(state.heroProfile.name === "大谷翔平" && job() === "athlete" && !/What does he do/.test(r[0]), "職業を言ったら省略: " + r[0]);
          r = talk(["My hero is Ado.", "She is a singer."], g);
          want(/What does Ado do\?$/.test(r[0]) && job() === "singer" && !/\bhe\b/i.test(r[1]), "歌手: " + r.join(" "));
        });
        talk(["My hero is my mother.", "She works at a hospital."]); want(job() === "other", "働く場所で答える");
        talk(["My hero is Kei.", "He is a singar."]); want(job() === "singer", "つづりミス");
        talk(["My hero is Kei.", "He is a kind person."]); want(!job(), "kind person は職業ではない");
        talk(["My hero is my father. He plays tennis on Sundays."]); want(!job(), "家族の趣味は職業ではない");
        const r = talk(["Hello!", "My hero is Ken.", "I don't know.", "I don't know.", "Yes."]);
        want(/Who is your hero/.test(r[0]) && /What does Ken do/.test(r[1]) && /singer/.test(r[2]) && !/job\?|do\?$/.test(r[3]), "わからないとき: " + r.join(" "));
        // 全部の職業・学年で、質問とヒントがそろい、同じ質問がくり返されない
        const word = (j) => (j.re.replace(/\(\?:[^()]*(\([^()]*\)[^()]*)*\)[^|]*/g, "").split("|").filter((w) => /^[a-z ]+$/.test(w))[0] || "sommelier");
        JOBS.forEach((j) => {
          j.q.trim().split("\n").forEach((l) => { if (l.split("|").length !== 6 || !/\?$/.test(l.split("|")[0])) out.push("データ: " + l); });
          ["He is", "She is", "They are"].forEach((s, i) => {
            if (i === 2 && !j.re) return;
            const answers = ["My hero is Kei.", i === 2 ? s + " " + word(j) + "s." : s + " " + withArticle(word(j)) + "."].concat(Array(9).fill("Yes."));
            const r = talk(answers, i + 1), qs = r.map((t) => t.split("\n").pop());
            want(job() === j.id, "職業を読み取れない: " + word(j) + " → " + job());
            want(new Set(qs).size === qs.length, "同じ質問: " + qs.join(" / "));
            const all = state.messages.filter((m) => m.role === "model").slice(2).map((m) => m.text + (m.hints || []).map((h) => " " + h.text).join("")).join(" ");
            want(!/undefined|JOB|\|/.test(all), "表示がおかしい: " + all.slice(0, 200));
            if (i === 1) want(!/\b(he|him|his)\b/i.test(all), "she に he がまざる: " + (/.{30}\b(he|him|his)\b.{20}/i.exec(all) || [""])[0]);
            if (i === 2) want(!/\b(he|him|his|does they|is they|they is|they has|they (always |sometimes )?does)\b/i.test(all), "they がおかしい: " + (/.{30}\b(he|him|his|does they|is they|they is|they has)\b.{20}/i.exec(all) || [""])[0]);
          });
        });
        return out;
      });
      if (bad.length) throw new Error([...new Set(bad)].slice(0, 8).join(" ｜ "));
    },
  },
  {
    name: "My Hero チャット: 第1回〜第6回で、同じ質問が1つも重ならない（全職業×全学年×有名人・家族・グループ）",
    file: "my-hero-tiyatuto.html",
    async run(page) {
      await page.addInitScript(() => { window.tailwind = window.tailwind || {}; });
      await page.goto(url(this.file));
      const bad = await page.evaluate(() => {
        const out = new Set();
        const word = (j) => (j.re.replace(/\(\?:[^()]*(\([^()]*\)[^()]*)*\)[^|]*/g, "").split("|").filter((w) => /^[a-z ]+$/.test(w))[0] || "sommelier");
        // 書いてある質問そのものの点検
        const banks = Object.keys(ROUND_QUESTIONS).map((r) => Object.values(ROUND_QUESTIONS[r]).join("")).concat(Object.values(JOB_EXTRA), Object.values(JOB_MORE), Object.values(THEME_MORE));
        banks.join("\n").split("\n").filter((l) => l.trim()).forEach((l) => { if (l.split("|").length !== 6 || !/\?$/.test(l.split("|")[0])) out.add("データ: " + l); });
        renderChat = () => {};
        // 500問以上あり、どの質問も、どこかの回・職業・相手で必ず選べる
        const every = new Set(), can = new Set();
        banks.concat(JOBS.map((j) => j.q), Object.values(SPORT_QUESTIONS), Object.values(GRADE_JOB_QUESTIONS)).join("\n").split("\n").filter((l) => l.trim()).forEach((l) => every.add(parseQuestion(l).en));
        JOBS.forEach((j) => ["", ...Object.keys(SPORT_QUESTIONS)].forEach((sport) => [false, true].forEach((family) => {
          if (sport && j.id !== "athlete") return;
          for (let r = 1; r <= 6; r++) {
            state.grade = 3; state.practiceRound = r;
            restartChatSession(false);
            state.heroProfile.isFamily = family;
            setHeroJob({ id: j.id, noun: "tester", sport: sport, works: "", jp: "" });
            const t = themeQuestions();
            jobQuestions().concat(t.base, t.up).forEach((q) => can.add(q.en.replace("a tester", "JOB")));
          }
        })));
        if (every.size < 500) out.add("質問が" + every.size + "問しかない");
        every.forEach((q) => { if (!can.has(q)) out.add("出番がない: " + q); });
        JOBS.forEach((j) => [1, 2, 3].forEach((g) => [["My hero is Kei.", "He is"], ["My hero is my mother.", "She is"], ["My hero is Kei.", "They are"]].forEach(([first, be]) => {
          if (be === "They are" && !j.re) return;
          const seen = {};
          state.grade = g;
          for (let round = 1; round <= 6; round++) {
            state.practiceRound = round;
            restartChatSession(false);
            const lines = [first, be === "They are" ? be + " " + word(j) + "s." : be + " " + withArticle(word(j)) + "."].concat(Array(10).fill("Yes."));
            lines.forEach((t, i) => {
              detectAndLockGender(t);
              if (state.lastAskedTopicId) state.askedTopics.push(state.lastAskedTopicId);
              state.messages.push({ role: "user", text: t });
              const m = generateContextAwareALTReply(t, i + 1);
              state.messages.push(m);
              if (!i) return;
              const q = m.text.replace(/\[[\s\S]*/, "").trim().split("\n").pop(), all = m.text + m.hints.map((h) => " " + h.text + h.desc).join("");
              if (seen[q] && !/^What sport do(es)? /.test(q)) out.add(`重なり（第${seen[q]}回と第${round}回、${j.id}）: ${q}`);
              seen[q] = round;
              if (/one more thing/.test(q)) out.add(`質問が足りない（第${round}回、中${g}、${j.id}、${be}）`);
              if (i === 1 && !state.heroProfile.jobInfo) out.add("職業を読み取れない: " + j.id);
              if (/undefined|JOB|\|/.test(all)) out.add("表示がおかしい: " + all.slice(0, 120));
              if (be === "She is" && /\b(he|him|his)\b/i.test(all)) out.add("she に he がまざる: " + q);
              if (be === "They are" && /\b(he|him|his|does they|is they|has they|relaxe|they ((always|never|sometimes|also|often) )?(?!always|sometimes|famous)[a-z]+s|they hasn't)\b/i.test(all.replace(/\b(are|do|did|have) they\b/gi, ""))) out.add("they がおかしい: " + all.slice(0, 160));
            });
          }
        })));
        return [...out];
      });
      if (bad.length) throw new Error(bad.length + "件 " + bad.slice(0, 12).join(" ｜ "));
    },
  },
  {
    name: "英語リズムタップ: 強弱のデータが正しい／実際の時間でたたいて判定できる／3問後に復習が出る",
    file: "eigo-rizumu.html",
    async run(page) {
      await page.goto(url(this.file));
      const bad = await page.evaluate(() => {
        const out = [], seen = {};
        [1, 2, 3].forEach((g) => {
          if (SONGS[g].length !== 16) out.push("文の数: 中" + g);
          SONGS[g].forEach((row) => {
            const s = parse(row), t = timing(s, 1), marks = t.syl.map((x) => (x.strong ? "*" : ".")).join("");
            if (seen[s.en] || !s.ja || !/^[A-Z][A-Za-z', ]*[.!?]$/.test(s.en)) out.push("文: " + s.en);
            seen[s.en] = 1;
            if (t.strong.length < 2 || /\.{4}/.test(marks) || s.words.some((w) => w.filter((x) => x.strong).length > 1)) out.push("強弱: " + s.en);
            if (t.syl.some((x, i) => i && x.time <= t.syl[i - 1].time) || t.syl[0].time <= 3 || t.syl[t.syl.length - 1].time >= t.end) out.push("時間: " + s.en);
          });
        });
        return out;
      });
      if (bad.length) throw new Error(bad.join(" / "));
      const status = () => page.evaluate(() => S.pos + "," + S.done + "," + S.first + "," + S.queue.map((q) => (q.review ? "R" : ".")).join(""));
      // 本物の時間で、スペースキーをたたく
      await page.click('[data-set="speed"] [data-v="normal"]');
      await page.click("#btn-start");
      await page.click("#btn-go");
      await page.evaluate(() => run.tm.strong.forEach((i) => setTimeout(() => document.dispatchEvent(new KeyboardEvent("keydown", { code: "Space", key: " ", bubbles: true })), (run.tm.syl[i].time - clock()) * 1000)));
      await page.waitForSelector("#fb:not(.hidden)", { timeout: 12000 });
      if ((await status()) !== "0,1,1,........") throw new Error("正しくたたいてもクリアにならない: " + (await status()));
      // 全部の音節をたたいたらクリアにならず、間に3問はさんで復習が出る
      await page.click("#btn-next");
      await page.evaluate(() => { startRun("play"); run.tm.syl.forEach((s) => judge(s.time)); run.strays.push(0, 0); finishRun(); });
      if ((await status()) !== "1,1,1,.....R...") throw new Error("復習の出方がおかしい: " + (await status()));
    },
  },
  {
    name: "共通部品（ELPKit）の全教材: 解説は「つぎへ」まで消えない／やめた後に音声が鳴らない／宝箱が開いて見返せる",
    file: "index.html",
    async run(page) {
      const browser = page.context().browser(), kit = fs.readFileSync(path.join(ROOT, "tools", "elpkit.js"), "utf8").trim(), bad = [];
      const used = pages.filter((f) => fs.readFileSync(path.join(ROOT, f), "utf8").includes('<script id="elpkit">')).map((f) => f.replace(".html", ""));
      used.forEach((f) => {
        if (!fs.readFileSync(path.join(ROOT, f + ".html"), "utf8").includes(kit)) bad.push(f + ": tools/elpkit.js と中身がちがう（node tools/sync-kit.js を実行）");
        if (!kitApps.apps[f]) bad.push(f + ": tests/kit-apps.js に動かし方がない");
      });
      const check = async (slug) => {
        const a = kitApps.apps[slug];
        /* 時計（clock）はコンテキストごとに1つなので、教材ごとに分ける */
        const own = await browser.newContext(), p = await own.newPage();
        await own.route(/^https?:\/\//, (r) => r.abort());
        const errs = [];
        p.on("pageerror", (e) => errs.push(e.message));
        const need = (c, m) => { if (!c) throw new Error(m); };
        try {
          await p.clock.install();
          await p.addInitScript(() => {
            window.__said = [];
            Object.defineProperty(window, "speechSynthesis", { configurable: true, value: { speak: (u) => { __said.push(u.text); setTimeout(() => u.onend && u.onend(), 10); }, cancel() {}, getVoices: () => [] } });
          });
          const h = Object.entries(kitApps.helpers).map(([k, f]) => `const ${k} = ${f};`).join("\n");
          const run = (f, arg) => p.evaluate(`(() => { ${h}\n return (${f})(${JSON.stringify(arg)}); })()`);
          const see = (s) => p.locator(s).first().isVisible();
          await p.goto(url(slug + ".html"));
          await p.clock.runFor(300);
          if (a.cdn && !(await p.evaluate(() => typeof rawQuestions !== "undefined"))) return;
          need(!(await see(".elpk-tips")), "宝箱を開ける前にコツが見えている");
          for (const good of a.noAnswer ? [] : [true, false]) {
            await run(a.start);
            await p.clock.runFor(a.wait || 600);
            await run(a.answer, good);
            await p.clock.runFor(9000);
            need(await see(".elpk-box"), (good ? "正解" : "不正解") + "のときの枠が出ない／自動で消えた");
            need((await see(".elpk-title")) === good, "「まねして言ってみよう」は正解のときだけ出るはず");
            if (a.noQuit) continue;
            const next = a.auto ? ".elpk-next" : a.next;
            need(await see(next), "「つぎへ」が出ない");
            await p.locator(next).first().click();
            await p.clock.runFor(a.wait || 600);
            need(!(await see(".elpk-box")), "「つぎへ」を押しても枠が消えない");
            // もう1問答え、音声が鳴る前にやめる
            await run(a.answer, true);
            await p.evaluate((q) => document.querySelector(q).click(), a.quit);
            const n = await p.evaluate(() => __said.length);
            await p.clock.runFor(5000);
            need((await p.evaluate(() => __said.length)) === n, "やめた後に音声が鳴った");
            need(!(await see(".elpk-box")), "やめた後に枠が残った");
          }
          if (a.end) {
            await run(a.start);
            await p.clock.runFor(a.wait || 600);
            await run(a.end);
            await p.clock.runFor(1500);
            need(await see(".elpk-chest .elpk-tip"), "結果画面で宝箱が開かない");
            if (a.noAnswer) need(await see(".elpk-list .elpk-say"), "結果画面に、聞き直せる一覧が出ない");
            await p.reload();
            await p.clock.runFor(300);
            need(await see(".elpk-tips"), "開けたコツを見返せない");
          }
          need(!errs.length, errs.join(" / "));
        } catch (e) { bad.push(slug + ": " + e.message.split("\n")[0] + (errs.length ? " / " + errs[0] : "")); }
        finally { await own.close(); }
      };
      const queue = used.filter((f) => kitApps.apps[f]);
      await Promise.all([0, 1, 2, 3].map(async () => { while (queue.length) await check(queue.shift()); }));
      if (bad.length) throw new Error(bad.join("　｜　"));
    },
  },
  {
    name: "投影用の3本（スモールトーク・ルーレット／消える音読／5秒チラ見）: 始めから終わりまで進み、1366×768の画面に収まる",
    file: "small-talk-roulette.html",
    async run(page) {
      await page.setViewportSize({ width: 1366, height: 768 });
      const pick = (n, v) => page.click(`label:has(input[name="${n}"][value="${v}"])`);
      const main = async (text) => {
        await page.waitForFunction((t) => { const b = document.getElementById("main"); return !b.disabled && b.textContent.includes(t); }, text, { timeout: 15000 });
        // 画面の下にボタンが隠れたり、横にはみ出したりしていないこと
        const over = await page.evaluate(() => {
          const r = document.getElementById("main").getBoundingClientRect(), d = document.documentElement;
          return r.bottom > innerHeight + 1 || r.right > innerWidth + 1 || d.scrollWidth > innerWidth + 1 || d.scrollHeight > innerHeight + 1;
        });
        if (over) throw new Error(`「${text}」の画面が 1366×768 に収まらない`);
        await page.click("#main");
      };
      for (const g of ["1", "3"]) {
        await page.goto(url("small-talk-roulette.html"));
        await pick("grade", g);
        await page.click("#start");
        for (const t of ["ルーレットを回す", "話す", "話すのを終える", "2回目へ", "話す", "話すのを終える", "次の話題へ"]) await main(t);
      }
      for (const g of ["1", "2", "3"]) {
        await page.goto(url("kieru-ondoku.html"));
        await pick("src", g);
        await page.selectOption("#pick", "3");
        await page.click("#start");
        const size = await page.evaluate(() => { const f = document.getElementById("fit"), t = document.getElementById("text"); return { px: parseFloat(getComputedStyle(t).fontSize), over: t.scrollHeight > f.clientHeight + 1 }; });
        if (size.over || size.px < 30) throw new Error(`消える音読 中${g}: 英文がはみ出すか、小さすぎる（${size.px}px）`);
        for (const t of ["次を消す", "次を消す", "次を消す", "次を消す", "全部消す"]) await main(t);
        const left = await page.locator("#text .w:not(.off)").count();
        if (left) throw new Error(`消える音読 中${g}: 最後に${left}語残る`);
        await main("答え合わせ");
        await main("もう1回");
      }
      for (const m of ["prog", "rel"]) {
        await page.goto(url("gobyo-chirami.html"));
        await pick("mode", m); await pick("see", "3"); await pick("num", "6");
        await page.click("#start");
        await main("見せる");
        await main("答え合わせ");
        for (let i = 0; i < 6; i++) await main("次の文");
        const cut = await page.evaluate(() => { const l = document.getElementById("list"); return l.scrollHeight - l.clientHeight; });
        if (cut > 1) throw new Error(`5秒チラ見 ${m}: 答えの一覧が${cut}pxはみ出す`);
        await main("次の絵へ");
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
  const loadPage = async (f) => {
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
  };
  const rest = process.env.ONLY ? [] : pages.slice();
  await Promise.all([0, 1, 2, 3].map(async () => { while (rest.length) await loadPage(rest.shift()); }));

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
  /* 一部だけ試すとき: ONLY=文字 node tests/smoke.js */
  for (const t of REGRESSIONS.filter((t) => !process.env.ONLY || t.name.includes(process.env.ONLY))) {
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
