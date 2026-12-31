/* 共通部品 ELPKit（解説を「つぎへ」まで残す・まねして言う・宝箱）を入れた教材の動かし方。smoke.js から使う。
   start: 始める／answer(good): 1問答える（true=正解, false=不正解）／end: 結果画面を出す
   auto: 以前は解説が自動で消えていた教材（ELPKit の「つぎへ」で進む）
   すべてブラウザの中で動く関数で、教材のグローバル変数をそのまま使う。 */
const tapWords = (sel, words, good) => {
  if (!good) words = words.slice().reverse();
  words.forEach((w) => {
    const b = [...document.querySelectorAll(sel)].find((x) => x.textContent === w && !x.disabled && !x.classList.contains("used"));
    if (!b) throw new Error("チップがない: " + w);
    b.click();
  });
};
const click = (s) => document.querySelector(s).click();
const pick = (btns, ok, good) => [...btns].find((b, i) => ok(b, i) === good).click();
const A = "auto";
module.exports = {
  helpers: { tapWords, click, pick },
  apps: {
    "risuningu-siyuteingu": { [A]: 1, start: () => { click('[data-grade="1"]'); click("#startBtn"); }, quit: "#quitBtn",
      answer: (good) => { if (!good) click('.sentence-card[data-correct="0"]'); click('.sentence-card[data-correct="1"]'); }, end: () => finishRound() },
    "deikutesiyon-resu": { [A]: 1, start: () => click("#start-btn"), quit: "#quit-btn",
      answer: (good) => { if (!good) return onRivalFinish(); const i = document.getElementById("type-input"); i.value = state.display; onType(); },
      end: () => { state.wins = 5; showResult(); } },
    "dong-ci-sotogong-chang": { [A]: 1, start: () => click("#btnStart"), quit: "#btnQuitToSettings",
      answer: (good) => judge((S.current.type === "be") === good ? "be" : "gen"), end: () => finishGame() },
    "san-dan-xian-s-kiyatuti": { [A]: 1, start: () => click("#startBtn"), quit: "#settingsBtn", noEnd: 1,
      answer: (good) => { const s = document.getElementById("subjectCard").textContent;
        const third = !/^(I|You|We|They)$| and |^(My|Our|The|His|Her|Your|These|Those)? ?\w+s$/.test(s);
        click((third === good) ? "#btnS" : "#btnNoS"); } },
    "xian-zai-jin-xing-xing-sunatupu": { [A]: 1, start: () => click("#startBtn"), quit: "#quitBtn",
      answer: (good) => { selectChoice(good ? current._correctPos : (current._correctPos + 1) % 3); fireShutter(); }, end: () => finishGame(true) },
    "yu-shun-siyuteingu": { [A]: 1, start: () => click("#startBtn"), quit: "#toSettingsBtn",
      answer: (good) => { if (!good) return onGroundHit(); S.current.q.words.forEach((_, i) => click(`.word-btn[data-pos="${i}"]`)); }, end: () => finishGame() },
    "fan-xin-tiyarenzi": { [A]: 1, start: () => click("#startBtn"), quit: "#settingsBtn", wait: 900,
      answer: (good) => { tapWords("#chips .chip", activeItems[current].answer, good); click("#sendBtn"); }, end: () => showResult() },
    "supidofan-xin-tiyarenzi": { [A]: 1, start: () => click("#start-btn"), quit: "#settings-btn",
      answer: (good) => { tapWords("#chip-pool .word-chip", state.queue[state.idx].q.a, good); click("#send-btn"); }, end: () => finishGame() },
    "sutoririre": { [A]: 1, start: () => click("#story-grid .btn"), quit: "#btn-quit",
      answer: (good) => { if (!good) return passMission(); tapWords("#chip-pool .word-chip", currentMission().answer, true); click("#btn-check"); },
      end: () => { state.failedQueue = []; finishStory(); } },

    "wen-kiqu-rikiyatutiya": { start: () => click("#start-btn"), quit: "#quit-btn", next: "#next-btn", wait: 900,
      answer: (good) => pickChip(current.chips.find((c) => !!c.correct === good)), end: () => showResult() },
    "deikutesiyonpazuru": { start: () => click("#startBtn"), quit: "#settingsBtn", next: "#nextBtn",
      answer: (good) => { tapWords("#bank .chip", wordsOf(current), good); click("#checkBtn"); }, end: () => showResult() },
    "dong-ci-bian-hua-masuta": { start: () => click("#btn-quiz"), quit: "#btn-quit", next: "#btn-next",
      answer: (good) => { const q = state.current, a = formOf(q.verb, q.form); pick(document.querySelectorAll("#choices button, .choice"), (b) => b.textContent.trim() === a, good); }, end: () => finishGame() },
    "du-jie-inhuohanta": { start: () => click('.mode-card[data-mode="mix"]'), quit: "#quit-btn", next: "#next-btn",
      answer: (good) => pick(document.querySelectorAll("#choices .choice"), (b) => b.querySelector("span:last-child").textContent === current.q.choices[current.q.ans], good), end: () => finishGame() },
    "du-jie-toreziyahanto": { start: () => click("#btnStart"), quit: "#btnSettings", next: "#btnNext",
      answer: (good) => pick(document.querySelectorAll("#choices .choice"), (b, i) => i === STORIES[current.qi].answer, good), end: () => showResult() },
    "du-jie-adobentiya": { start: () => { startQuest(); questBegin(); }, quit: ".back-btn", next: "#q-fb .btn",
      answer: (good) => questAnswer(Q.queue[Q.qi].choices.findIndex((c) => !!c.ok === good)), end: () => showResult("quest", 3, "", "") },
    "du-jie-misuteritan-zhen": { start: () => startCase(0), quit: "#back-settings", next: "#q-next",
      answer: (good) => { const c = caseRun.data.questions[caseRun.queue[caseRun.pos].qi]; pick(document.querySelectorAll("#play-area .choice"), (b) => +b.dataset.choice === c.answer, good); } },
    "sutoripazuru": { start: () => click("#btnStart"), quit: "#btnSettingsPlay", next: "#btnNext",
      answer: (good) => { const o = current.story.sentences.map((_, i) => i); if (!good) o.reverse(); o.forEach(place); checkAnswer(); }, end: () => showResult() },
    "yi-wen-ci-reda": { start: () => click("#btn-start"), quit: "#btn-quit", next: "#btn-next",
      answer: (good) => { const a = pool[queue[pos]].answer; pick(document.querySelectorAll("#choices .choice"), (b) => b.textContent === a, good); }, end: () => showResult() },
    "kurabetetoku": { start: () => { click('[data-grade="1"]'); click("#btn-start"); startStage2(); }, quit: "#btn-settings", next: "#btn-next2",
      answer: (good) => { tapWords("#chipbank .chip", tokenize(curSent.s), good); click("#btn-check2"); }, end: () => showResult() },
    "ying-wen-kurahutogong-fang": { start: () => click("#startBtn"), quit: "#toSettingsBtn", next: "#nextBtn",
      answer: (good) => { tapWords("#chips .chip", QUESTIONS[queue[ptr].q].slots.map((s) => s.w), good); craft(); }, end: () => showResult() },
    "ying-wen-monsutabatoru": { start: () => click("#btn-start"), quit: "#btn-to-settings", next: "#btn-next",
      answer: (good) => { tapWords("#pool-zone .chip", current.q.en.split(" "), good); click("#btn-attack"); }, end: () => finishGame(true) },
    "yu-shun-toreningu": { start: () => click("#start-mix"), quit: "#btn-back", next: "#btn-next",
      answer: (good) => { tapWords("#pool .chip", currentItem().q.words, good); click("#btn-check"); }, end: () => showResult() },
    "xian-zai-jin-xing-xing-masuta-50": { start: () => click("[data-level]"), quit: "#quitToLevelBtn", next: "#nextBtn",
      answer: (good) => { const q = activeQ[queue[pos]];
        if (q.t === "input") el("textInput").value = good ? q.ans : "zzz";
        else if (q.t === "reorder") { tapWords("#questionArea .chip", q.ansWords, good); }
        else click(`[data-opt="${good ? q.ans : (q.ans + 1) % q.options.length}"]`);
        doCheck(); }, end: () => showResult() },
    "ying-yu-zhong-yao-biao-xian-masuta-100": { cdn: 1, noQuit: 1, start: () => { const t = document.getElementById("type-select"); t.value = "fill"; t.dispatchEvent(new Event("change")); },
      answer: (good) => { const c = [...document.querySelectorAll('[id^="card-"]')].find((x) => x.querySelector(".fill-choice-btn:not([disabled])") && !userAnswers[x.id.slice(5)]);
        const q = rawQuestions.find((x) => x.id === c.id.slice(5)); pick(c.querySelectorAll(".fill-choice-btn"), (b) => b.dataset.opt === q.correct, good); } },
    "eigo-rizumu": { start: () => click("#btn-start"), quit: "#btn-quit", next: "#btn-next",
      answer: (good) => { startRun("play"); if (good) run.tm.strong.forEach((i) => judge(run.tm.syl[i].time)); finishRun(); }, end: () => finishGame() },
    "bunpou-batoru": { start: () => click("#btn-start"), quit: "#btn-settings", next: "#btn-next",
      answer: (good) => { const a = state.queue[state.qi].item.c[0]; pick(document.querySelectorAll("#choices .choice-btn"), (b) => b.textContent === a, good); }, end: () => finishGame(true) },
    "dong-ci-kiyatuti": { noAnswer: 1, start: () => click("#modeList button"), end: () => { missWords = [answerWord]; score = 9999; finishGame(); } },
    "boisuran": { noAnswer: 1, start: () => click("#startBtn"), end: () => { G.missed = [{ en: "I like tea." }]; finishGame(true); } },
  },
};
module.exports.apps["xian-zai-jin-xing-xing-masuta-50-fou-ding-wen-yi-wen-wen"] = { ...module.exports.apps["xian-zai-jin-xing-xing-masuta-50"], quit: "#quitToSetupBtn", start: () => { click("[data-grade]"); window.activeQ = QUESTIONS; } };
module.exports.apps["du-jie-misuteritan-zhen"].end = () => showResult({ caseLabel: "", score: 1, max: 1, lines: [] });
