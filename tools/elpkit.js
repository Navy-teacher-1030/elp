/* ELPKit: 全アプリ共通の部品。直すときは tools/elpkit.js を直し、node tools/sync-kit.js で全アプリに反映する。
   next()  解説を「つぎへ」を押すまで残す／mimic() まねして言う練習／chest() 宝箱／init() 開けたコツの見返し欄
   point() 英文の形に合わせた短い解説。データはこの端末の中だけに保存し、外には送らない。 */
window.ELPKit = (function () {
  "use strict";
  var TIPS = {
    mimic: { title: "まねして言うと、どんないいことがあるの？",
      body: "まねして言おうとすると、英語の音をよく聞くようになるよ。自分の口でも言ってみると、にている音のちがいに気づきやすくなるんだ。うまく言えなくてもだいじょうぶ、聞こえたとおりにまねしてみよう！" },
    review: { title: "まちがえた問題が、もう一度出てくるのはなぜ？",
      body: "少し時間をあけて思い出そうとすると、おぼえたことが頭に残りやすくなるよ。だから、まちがえた問題は少しあとでもう一度出てくるんだ。「さっきのはどっちだったかな？」と思い出してから答えてみよう！" },
    spacing: { title: "一度にたくさんより、少しずつがいいのはなぜ？",
      body: "同じ時間なら、一日にまとめてやるより、何日かに分けたほうが、おぼえたことを忘れにくいよ。今日はここまでにして、また明日1回やってみよう！" },
    /* ここから下は文法・語順の教材用（各教材の ELPKit.init の tips で選ぶ） */
    subject: { title: "選ぶ前に、主語をたしかめるのはなぜ？",
      body: "答えを選ぶ前に、主語に指を置いてみよう。主語がわかると、am / is / are や s を選びやすくなるよ。" },
    reason: { title: "正解した文も、理由を言ってみるのはなぜ？",
      body: "正解した文も、なぜそうなるのか自分の言葉で言ってみよう。言えなかったところが、もう一度見るところだよ。" }
  };
  var TRIES = 3; /* クリアできなくても、この回数で宝箱が開く */
  var conf = { key: "", tips: ["mimic", "review", "spacing"], host: null };

  var CSS =
    ".elpk{box-sizing:border-box;margin:12px auto 0;padding:12px 14px;width:100%;max-width:760px;background:#fff;color:#22303c;border:2px solid #f2b234;border-radius:16px;text-align:left;font-size:16px;line-height:1.6;font-weight:700;scroll-margin:12px 0 84px}" +
    ".elpk *{box-sizing:border-box}.elpk p{margin:0;color:#22303c}.elpk p+p,.elpk .elpk-row{margin-top:8px}" +
    ".elpk-why{padding:8px 12px;background:#eef6ff;border-radius:10px;font-size:15px}" +
    ".elpk-title{font-weight:900}.elpk-title small{font-size:13px;color:#5b6b78;font-weight:700}" +
    ".elpk-row{display:flex;flex-wrap:wrap;align-items:center;gap:8px 14px}" +
    ".elpk-en{flex:1 1 220px;font-size:21px;font-weight:900;line-height:1.4}.elpk-en small{font-size:14px;color:#5b6b78}" +
    ".elpk button{font:inherit;font-weight:900;cursor:pointer;min-height:48px;padding:8px 18px;border-radius:14px;border:2px solid #1f6fb2;background:#fff;color:#1f6fb2}" +
    ".elpk .elpk-next{display:block;width:100%;margin-top:12px;font-size:18px;border-color:#1c7a45;background:#1c7a45;color:#fff}" +
    ".elpk button:focus-visible{outline:3px solid #f2b234;outline-offset:2px}" +
    ".elpk-chest{background:#fff8e6;text-align:center;margin-bottom:12px}.elpk-chest h3{margin:4px 0 8px;font-size:19px;font-weight:900;color:#22303c}" +
    ".elpk-chest svg{width:110px;height:95px;overflow:visible;margin-top:10px}.elpk-tip{text-align:left}.elpk-tip b{display:block;font-size:17px}.elpk-note{font-size:13px;color:#5b6b78!important}" +
    ".elpk .lid{transform-box:fill-box;transform-origin:0 100%;transform:rotate(-24deg);animation:elpk-lid .7s .4s ease both}@keyframes elpk-lid{from{transform:rotate(0)}}" +
    ".elpk summary{cursor:pointer;font-size:17px;font-weight:900;line-height:32px}.elpk details[open] .elpk-tip{margin-top:10px}" +
    "@media (prefers-reduced-motion:reduce){.elpk .lid{animation:none}}";
  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }
  function button(cls, text, fn) {
    var b = el("button", cls, text);
    b.type = "button";
    b.addEventListener("click", fn);
    return b;
  }
  function addCss() {
    if (document.getElementById("elpk-css")) return;
    var s = el("style", "", CSS);
    s.id = "elpk-css";
    document.head.appendChild(s);
  }

  /* ---------- 音声 ---------- */
  var timers = [], talking = false;
  var canSpeak = "speechSynthesis" in window && "SpeechSynthesisUtterance" in window;
  function speak(text) {
    if (!canSpeak) return;
    try {
      speechSynthesis.cancel();
      var u = new SpeechSynthesisUtterance(text);
      u.lang = "en-US";
      u.rate = 0.9;
      var v = speechSynthesis.getVoices().filter(function (x) { return /^en[-_]US/i.test(x.lang); })[0];
      if (v) u.voice = v;
      talking = true;
      speechSynthesis.speak(u);
    } catch (e) {}
  }
  /* これから鳴る音声と、この部品が鳴らしている音声だけを止める */
  function hush() {
    timers.forEach(clearTimeout);
    timers = [];
    if (talking) { talking = false; try { speechSynthesis.cancel(); } catch (e) {} }
  }

  /* ---------- 解説の下に出す枠（画面に1つだけ） ---------- */
  var box = null, watch = null, pad = null;
  function clear() {
    hush();
    clearInterval(watch);
    if (pad !== null) { document.body.style.paddingBottom = pad; pad = null; }
    if (box && box.parentNode) box.parentNode.removeChild(box);
    box = null;
  }
  document.addEventListener("click", function (e) {
    if (box && !box.contains(e.target)) hush();
  }, true);
  function open(host, before) {
    clear();
    addCss();
    box = el("div", "elpk elpk-box");
    host.insertBefore(box, before && before.parentNode === host ? before : null);
    /* 「やめる」などで画面が変わったら、音声も枠も片づける */
    watch = setInterval(function () { if (box && !box.getClientRects().length) clear(); }, 200);
    return box;
  }
  function addMimic(b, o) {
    if (!o.en) return;
    if (o.ok === false) {
      if (canSpeak) b.appendChild(button("elpk-say", "🔊 正しい文を聞く", function () { speak(o.say || o.en); }));
      return;
    }
    var t = el("p", "elpk-title", "🗣 まねして言ってみよう！ ");
    t.appendChild(el("small", "", "（やらずに つぎへ進んでもOK）"));
    b.appendChild(t);
    var row = el("div", "elpk-row"), en = el("p", "elpk-en", o.en);
    en.lang = "en";
    row.appendChild(en);
    if (canSpeak) row.appendChild(button("elpk-say", "🔊 もう一度聞く", function () { speak(o.say || o.en); }));
    b.appendChild(row);
    if (o.auto !== false) timers.push(setTimeout(function () { speak(o.say || o.en); }, 700));
  }
  /* 演出を見せてから、「つぎへ」が右下のホームボタンに隠れない位置まで動かす */
  function show(b, go) {
    timers.push(setTimeout(function () {
      var calm = window.matchMedia && matchMedia("(prefers-reduced-motion:reduce)").matches;
      var n = b.querySelector(".elpk-next"), t = go || b;
      if (window.innerWidth <= 1080) { pad = document.body.style.paddingBottom; document.body.style.paddingBottom = "96px"; }
      t.style.scrollMarginBottom = "84px";
      t.scrollIntoView({ behavior: calm ? "auto" : "smooth", block: "nearest" });
      if (n) n.focus({ preventScroll: true });
    }, 800));
  }
  /* o = { ok:正解か, en:正しい英文, say:読み上げる文(省略すると en), why:短い解説, label:ボタンの文字, before:この要素の前に入れる, auto:falseなら自動で読まない, go:教材側の「つぎへ」ボタン } */
  function mimic(host, o) {
    if (!host || !o.en && !o.why) return;
    var b = open(host, o.before);
    if (o.why) b.appendChild(el("p", "elpk-why", "💡 " + o.why));
    addMimic(b, o);
    show(b, o.go || o.before);
  }
  function next(host, o, go) {
    var b = open(host, o.before), done = false;
    if (o.why) b.appendChild(el("p", "elpk-why", "💡 " + o.why));
    addMimic(b, o);
    b.appendChild(button("elpk-next", o.label || "つぎへ ▶", function () {
      if (done) return;
      done = true;
      clear();
      go();
    }));
    show(b);
  }

  /* ---------- 宝箱 ---------- */
  function load() {
    try {
      var d = JSON.parse(localStorage.getItem("elpTips:" + conf.key));
      if (d && Array.isArray(d.opened)) return { tries: Number(d.tries) || 0, opened: d.opened };
    } catch (e) {}
    return { tries: 0, opened: [] };
  }
  function tipView(id) {
    var p = el("p", "elpk-tip");
    p.appendChild(el("b", "", TIPS[id].title));
    p.appendChild(document.createTextNode(TIPS[id].body));
    return p;
  }
  /* 結果画面まで進んだら1回と数え、クリアか3回目でコツを1つ開ける */
  function chest(host, cleared, before) {
    clear();
    addCss();
    Array.prototype.forEach.call(document.querySelectorAll(".elpk-chest"), function (x) { x.parentNode.removeChild(x); });
    var d = load(), id = conf.tips.filter(function (t) { return d.opened.indexOf(t) === -1; })[0];
    if (!host || !id) return;
    d.tries++;
    var c = el("div", "elpk elpk-chest");
    if (cleared || d.tries >= TRIES) {
      d.tries = 0;
      d.opened.push(id);
      c.innerHTML = '<svg viewBox="0 0 120 104" aria-hidden="true"><path d="M60 50 30 6M60 50V0M60 50 90 6" stroke="#ffd966" stroke-width="6" stroke-linecap="round"/><g class="lid"><path d="M14 50V38a18 18 0 0 1 18-18h56a18 18 0 0 1 18 18v12z" fill="#b9772f" stroke="#5a3510" stroke-width="4"/></g><rect x="14" y="50" width="92" height="46" rx="6" fill="#d08b3c" stroke="#5a3510" stroke-width="4"/><rect x="50" y="44" width="20" height="24" rx="5" fill="#ffd34d" stroke="#5a3510" stroke-width="4"/></svg>';
      c.appendChild(el("h3", "", (cleared ? "クリア" : TRIES + "回ちょうせんした") + "のごほうび！ 宝箱が開いたよ"));
      c.appendChild(tipView(id));
      c.appendChild(el("p", "elpk-note", "このコツは、スタート画面でいつでも見返せるよ。"));
    } else {
      c.appendChild(el("p", "", "🎁 クリアするか、あと" + (TRIES - d.tries) + "回ちょうせんすると、宝箱が開くよ！"));
    }
    try { localStorage.setItem("elpTips:" + conf.key, JSON.stringify(d)); } catch (e) {}
    host.insertBefore(c, before && before.parentNode === host ? before : host.firstChild);
    tips();
  }
  /* スタート画面の見返し欄。開けたコツがあるときだけ出す（ねらいを先に見せない） */
  function tips() {
    var host = typeof conf.host === "string" ? document.querySelector(conf.host) : conf.host;
    var old = document.querySelector(".elpk-tips");
    if (old) old.parentNode.removeChild(old);
    var got = load().opened.filter(function (id) { return TIPS[id]; });
    if (!host || !got.length) return;
    addCss();
    var w = el("div", "elpk elpk-tips"), d = el("details");
    d.appendChild(el("summary", "", "📖 開けたコツ（" + got.length + "）"));
    got.forEach(function (id) { d.appendChild(tipView(id)); });
    w.appendChild(d);
    host.appendChild(w);
  }
  function init(o) {
    for (var k in o) conf[k] = o[k];
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", tips);
    else tips();
  }
  /* 結果画面の見直し欄。items = [{ en, ja }] */
  function list(host, title, items, before) {
    Array.prototype.forEach.call(document.querySelectorAll(".elpk-list"), function (x) { x.parentNode.removeChild(x); });
    if (!host || !items.length) return;
    addCss();
    var w = el("div", "elpk elpk-list");
    w.appendChild(el("p", "elpk-title", title));
    items.forEach(function (it) {
      var row = el("div", "elpk-row"), en = el("p", "elpk-en", it.en);
      en.lang = "en";
      if (it.ja) en.appendChild(el("small", "", "　" + it.ja));
      row.appendChild(en);
      if (canSpeak) row.appendChild(button("elpk-say", "🔊 聞く", function () { speak(it.en); }));
      w.appendChild(row);
    });
    host.insertBefore(w, before && before.parentNode === host ? before : null);
  }
  /* 文章を1文ずつに分ける（Mr. などでは切らない） */
  function sentences(text) {
    return (text.replace(/\b(Mr|Ms|Mrs|Mt|Dr)\. /g, "$1\u0002 ").match(/[^.!?]+(?:[.!?]+["”]?|$)(?=\s|$)/g) || [text])
      .map(function (x) { return x.replace(/\u0002/g, ".").trim(); });
  }
  /* 自分の答えと正しい文をくらべ、最初にちがうところを短く伝える */
  function diff(mine, right) {
    var a = mine ? mine.split(" ") : [], b = right.split(" "), i = 0;
    if (!a.length || mine === right) return "";
    while (i < a.length && a[i] === b[i]) i++;
    if (i >= b.length) return "「" + a[i] + "」は、いらない語だよ。";
    if (i >= a.length) return "「" + a[i - 1] + "」のあとに「" + b[i] + "」が入るよ。";
    if (!i) return "この文は「" + b[0] + "」から始めるよ。";
    return "「" + b[i - 1] + " " + a[i] + "」ではなく「" + b[i - 1] + " " + b[i] + "」だよ。";
  }

  /* ---------- 英文の形に合わせた短い解説（上から順に、最初に合ったものを使う） ---------- */
  var PP = "(?:[a-z]+ed|been|spoken|built|made|written|broken|seen|done|gone|known|read|loved|eaten|taken|given|sung|held|sent|taught|told|heard|bought|found|left|lost|met|had|come|become|begun|drunk|driven|won|kept|used|born)";
  var BE = "(?:am|is|are|was|were|be|been|'m|'s|'re|isn't|aren't|wasn't|weren't)";
  var ADV = "(?:(?:not|never|already|just|ever|yet|also|always|really|still|finally|often) )*";
  var S2 = "(?:(?:my|your|his|her|the|this|that|our|their|its|these|those) )?[A-Za-z]+ ";
  var RULES = [
    ["^(?:I wish|If (?:I|he|she|it|we|you|they) (?:were|had|could|knew|lived)|What would you do if)", "「もし〜だったら」と、今とはちがうことを言う文。今の話なのに were や had、could のような過去の形を使うのがポイント。"],
    ["\\b(?:have|has|haven't|hasn't|I've|we've|you've|they've|he's|she's|it's) " + ADV + "been [a-z]+ing\\b", "have / has ＋ been ＋ 〜ing で「（前から今まで）ずっと〜している」。been をぬかしやすいから気をつけよう。"],
    ["^(?:(?:How|What|Where|Who|Why|Which)(?: (?:long|many|times|often|much|sport|books?|food|country))* )?(?:Have|Has|have|has) " + S2 + ADV + PP + "\\b", "「〜したことがありますか」「もう〜しましたか」は Have / Has を主語の前に出し、動詞は過去分詞にするよ。Do や Did は使わないよ。"],
    ["\\b(?:have|has|haven't|hasn't|I've|We've|You've|They've|I'd) " + ADV + PP + "\\b(?!.*\\?)", "have / has ＋ 過去分詞で、前のことが今につながっていることを表すよ。never や already、just は have / has のすぐあとに入れるよ。"],
    ["\\b(?:tell|know|wonder|remember|understand|sure|asked|show)(?: me| you| us| him| her)? (?:when|where|what|why|who|how|which)\\b(?! to)", "文の中に疑問詞が入ると、そのあとは「主語 → 動詞」のふつうの順。質問文の順にしないのがポイント。"],
    ["\\b(?:how|what|where|when) to [a-z]+", "疑問詞 ＋ to ＋ 動詞のもとの形。how to 〜 なら「〜のしかた」、what to 〜 なら「何を〜すればよいか」という意味になるよ。"],
    ["\\b(?:so [a-z]+ that|too [a-z]+ (?:for [a-z]+ )?to)\\b", "too … to 〜 は「…すぎて〜できない」、so … that 〜 は「とても…なので〜」。セットの形でおぼえよう。"],
    ["\\b(?:want|wants|wanted|asked|ask|told|tell|tells|help|helped|let|lets|made|make|makes) (?:me|you|him|her|us|them|my [a-z]+|his [a-z]+)(?: to)? (?:go|come|clean|open|read|help|carry|do|play|study|use|know|be|stay|wash|speak|try|take|bring|finish|feel|join|write|call|cook|sing|laugh|smile|cry|wait)\\b", "「人に〜するように言う」「人に〜させる」などの文。動詞のすぐあとに「人」、そのあとに「すること」をならべるよ。"],
    ["\\b(?:one|book|books|boy|girl|man|woman|friend|friends|teacher|student|students|person|people|movie|song|cake|dog|cat|house|car|park|place|country|thing|city|school|shop|restaurant|bike|bag|picture|letter|language|story|watch|computer|room|train|bus|museum|town|sister|brother|child|children|singer|player|food|sport|festival|camera|pen|racket|game) (?:who|which|that|whose|where)(?: (?!is that)[A-Za-z']+)+", "人やものを、うしろから文で説明する形だよ。日本語は「〜する → 人」、英語は「人 → who 〜」と、順番が逆になるよ。"],
    ["\\b(?:boy|girl|man|woman|dog|cat|people|student|students|children|sister|friend) (?:[a-z]+ing)(?: (?:there|over|by|in|on|at|under|with|the|a|to|is|near|next)\\b)", "「〜している人」と説明する言葉が2語以上のときは、うしろに置くよ。日本語とは順番が逆になるよ。"],
    ["\\b(?:car|book|books|song|letter|picture|language|teacher|house|bag|watch|cake|room|story|photo|photos|camera|computer) (?:made|loved|written|taken|spoken|painted|built|called|used|sung|broken|sent|bought)(?: (?:in|by|at|on|with|to|for|last)\\b)", "「〜された もの」と説明する言葉が2語以上のときは、うしろに置くよ。日本語とは順番が逆になるよ。"],
    ["\\b[Tt]he (?:book|cake|movie|song|bag|person|people|watch|picture|pen|bike|letter|gift|food|dress) (?:I|you|he|she|we|they) [a-z]+", "「私が買った本」は the book ＋ I bought。説明する文をうしろに置くよ。日本語とは順番が逆になるよ。"],
    ["\\b(?:" + BE + ") (?:not |never |also |always |often |soon |just )*(?!interested|surprised|excited|tired|worried|bored|scared|pleased|gone|had|made of)" + PP + "\\b|\\b(?:Is|Are|Was|Were) " + S2 + PP + "\\b", "be動詞 ＋ 過去分詞で「〜される」「〜された」という意味になるよ。be動詞をわすれやすいから気をつけよう。"],
    ["\\b(?:[a-z]+er|more [a-z]+|better|worse|less [a-z]+) than\\b|\\bbetter\\b", "2つをくらべるときは、「〜er」か「more ＋ 長めの語」。than のあとに、くらべる相手がくるよ。"],
    ["\\bas (?:[a-z]+) (?:as|to)\\b", "as … as 〜 で「〜と同じくらい…」。間に入る語は、er などをつけない、もとの形だよ。"],
    ["\\b(?:the|The) (?:[a-z]+est|best|worst|most [a-z]+)\\b", "3つ以上の中で「いちばん」は、the 〜est か the most 〜。the をわすれやすいよ。「〜の中で」は in か of だよ。"],
    ["^There (?:is|are|was|were|isn't|aren't|wasn't)|^(?:Is|Are|Was|Were) there|^Yes, there|^No, there", "「〜がある／いる」は There ＋ be動詞 〜。うしろのものが1つなら is、2つ以上なら are だよ。"],
    ["^It(?:'s| is| was)(?: not| very| really| so)? [a-z]+ (?:for [a-z]+ )?to [a-z]+", "It is … to 〜 で「〜することは…だ」。長くなる「〜すること」は、うしろに置くよ。"],
    ["\\b(?:enjoy|enjoys|enjoyed|finish|finished|stop|stopped|like|likes|love|good at|interested in|about|for|forward to|before|after|without|by|start|started) (?!morning|evening|during|something|anything|nothing|thing|spring)[a-z]+ing\\b", "「〜すること」を動詞の ing 形で表しているよ。enjoy や finish、at や in のあとは、to 〜 ではなく ing 形だよ。"],
    ["\\b(?:going to) [a-z]+", "be going to ＋ 動詞のもとの形で「〜するつもりです」。be動詞をわすれやすいから気をつけよう。"],
    ["\\b(?:was|were|wasn't|weren't|Was|Were)\\b.*\\b(?!morning|evening|interesting|exciting|something|anything|during|king|spring|amazing)[a-z]+ing\\b", "was / were ＋ 〜ing で「（そのとき）〜していた」。was / were をわすれやすいから気をつけよう。"],
    ["\\b(?:am|is|are|'m|'s|'re|not|isn't|aren't|Am|Is|Are)\\b.*\\b(?!morning|evening|interesting|exciting|something|anything|during|king|spring|amazing|building|sing\\b|bring|thing)[a-z]+ing\\b|'(?:m|s|re) [a-z]+ing\\b", "「今〜している」は be動詞 ＋ 〜ing。be動詞か ing の、どちらか1つだけにしてしまいやすいよ。"],
    ["\\b(?:have|has|had) to\\b", "have to / has to ＋ 動詞のもとの形で「〜しなければならない」。to をわすれないようにしよう。"],
    ["\\b(?:want|wants|wanted|hope|decided|need|needs|like|likes|plan|tried|try|went|go|came|come|stopped|use|study|studied|things|something|anything|time|chance|nice|glad|happy|sad|surprised|excited|books|work|way|news|sorry|homework|money|enough) (?:(?!to\\b)[a-z]+ ){0,3}to (?!the\\b|my\\b|his\\b|her\\b|your\\b|school\\b|a\\b|bed\\b|an\\b|our\\b|work\\b|it\\b|this\\b|me\\b|you\\b)[a-z]+", "to ＋ 動詞のもとの形で「〜すること」「〜するために」「〜するための」などを表すよ。to のあとの動詞に s や ed はつけないよ。"],
    ["(?:^|[.] )(?:What|Where|When|Who|Whose|Why|How|Which)(?: [a-z]+)? (?:will|shall|can|should|would|could|must)\\b", "たずねる言葉（疑問詞）が先頭。そのあとに can / will などを、主語の前に置くよ。"],
    ["^(?:What|Where|When|Who|Why|How|Which)(?: [a-z]+){0,2} (?:do|does|did)\\b", "たずねる言葉（疑問詞）が先頭で、そのあとは do / does / did → 主語 → 動詞のもとの形。日本語とは順番がちがうよ。"],
    ["^(?:What|Where|When|Who|Whose|Why|How|Which)\\b.*\\b(?:is|are|was|were|am)\\b|^(?:What|Who|Where|How)'s", "たずねる言葉（疑問詞）が先頭で、そのあとに be動詞 → 主語。「〜は」にあたる主語を先に言いたくなるので気をつけよう。"],
    ["^(?:Can|Could|Will|Would|Shall|May|Should|Must)\\b", "質問やお願いは、Can や Will を主語の前に出すよ。そのあとの動詞はもとの形だよ。"],
    ["^(?:Do|Does|Did)\\b", "質問は Do / Does / Did で始めるよ。Does や Did を使ったら、動詞はもとの形にもどすよ。"],
    ["^(?:Is|Are|Am|Was|Were)\\b", "be動詞の質問は、be動詞を主語の前に出すよ。Do や Does は使わないよ。"],
    ["^(?:Yes|No|Sure),? (?:it|he|she|they|I|we|you)(?:'m| [a-z']+)(?: not)?[.!]?$", "短く答える文。質問で使われた語（do / can / be動詞など）を、答えでも使うよ。"],
    ["\\b(?:will|won't|I'll|I'd|we'll|he'll|she'll|it'll|can|can't|cannot|must|mustn't|should|shouldn't|may|could|couldn't|would)\\b", "can や will、should などは動詞の前に置くよ。そのあとの動詞はもとの形で、s や ed はつけないよ。"],
    ["\\b(?:don't|doesn't|didn't|do not|does not|did not)\\b", "「〜しない」は don't / doesn't / didn't を動詞の前に置くよ。そのあとの動詞はもとの形だよ。"],
    ["\\b(?:because|when|if|before|after|that|while|so|but|Because|When|If) (?:I|he|she|it|we|you|they|my [a-z]+|the [a-z]+|his [a-z]+|her [a-z]+) [a-z]", "because や when、if、that などで2つの文をつないでいるよ。つなぐ言葉のあとは「主語 → 動詞」の順だよ。"],
    ["\\b(?:gave|give|gives|showed|show|shows|teaches|teach|taught|sent|send|bought|told|tell) (?:me|you|him|her|us|them)\\b", "「人に ものを〜する」は、動詞 →「人」→「もの」の順だよ。"],
    ["\\b(?:am|is|are|was|were|isn't|aren't|wasn't|weren't)\\b|'(?:m|re)\\b|\\b(?:[Ii]t|[Hh]e|[Ss]he|[Tt]hat|[Ww]hat|[Tt]here)'s\\b", "be動詞の文。be動詞は「〜です」「〜にいる」という意味で、主語のすぐあとに置くよ。日本語のように文の最後には置かないよ。"],
    ["(?:^|[.,] )(?:Please |Don't |Let's |let's |Go |Turn |Open |Look |Take |Be |Call )", "「〜して」「〜しよう」という文。主語は言わずに、動詞から始めるよ。"],
    ["^(?:Yes, |No, )?(?:He|She|It|My [a-z]+|Our [a-z]+|His [a-z]+|Her [a-z]+|The [a-z]+|[A-Z][a-z]+|That) (?:also |often |always |usually |sometimes |never )?(?:[a-z]+s)\\b", "主語が「私」「あなた」以外の1人・1つなので、動詞に s がつくよ。わすれやすいから気をつけよう。"],
    ["\\b(?:[a-z]+ed|went|had|saw|bought|got|made|took|came|ate|met|wrote|read|ran|gave|left|found|won|sang|spoke|told|swam|slept|drank|heard|knew|began|thought|felt|built|taught|did|said|became|broke|lost|sent|sat|flew|drew|grew|kept|cut|put)\\b.*(?:yesterday|last|ago|this morning|when|in \\d|today)|\\b(?:[a-z]+ed|went|saw|bought|got|made|took|came|ate|met|wrote|ran|gave|left|found|won|sang|swam|slept|paid)\\b", "前にしたことを言う文。動詞は過去の形にして、主語のすぐあとに置くよ。"],
    [".", "英語は「だれが → どうする → 何を」の順。日本語は動詞が最後だけど、英語は主語のすぐあとに動詞がくるよ。"]
  ].map(function (r) { return [new RegExp(r[0]), r[1]]; });
  function point(en) {
    for (var i = 0; i < RULES.length; i++) if (RULES[i][0].test(en)) return RULES[i][1];
  }

  return { init: init, next: next, mimic: mimic, chest: chest, tips: tips, list: list, diff: diff, sentences: sentences, point: point, clear: clear, TIPS: TIPS };
})();
