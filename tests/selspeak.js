// index.html 인라인 스크립트를 DOM 스텁 위에서 돌려 선택 발음 로직만 검증
const fs = require("fs");
const path = require("path").join(__dirname, "..") + "/";
const html = fs.readFileSync(path + "index.html", "utf8");
const inline = html.match(/<script>([\s\S]*?)<\/script>/)[1];

// ── 최소 DOM 스텁
let selection = { ranges: [], isCollapsed: true, text: "",
  removeAllRanges() { this.ranges = []; this.isCollapsed = true; this.text = ""; },
  addRange(r) { this.ranges = [r]; this.isCollapsed = false; this.text = r.text; },
  getRangeAt() { return this.ranges[0]; },
  toString() { return this.text; } };

const mkEl = (tag) => ({
  tagName: tag, id: "", className: "", textContent: "", innerHTML: "", dataset: {},
  style: {}, children: [], offsetWidth: 110, offsetHeight: 36,
  appendChild(c) { this.children.push(c); }, remove() {},
  addEventListener() {}, getBoundingClientRect: () => ({ left: 100, top: 200, width: 300, height: 50 }),
});
const ELS = {};
global.document = {
  body: mkEl("body"),
  documentElement: mkEl("html"),
  createElement: mkEl,
  getElementById: (id) => ELS[id] || null,
  querySelector: (sel) => (ELS[sel] ||= mkEl("div")), querySelectorAll: () => [],
  addEventListener(ev, fn) { (this._h ||= {})[ev] = fn; },
};
document.body.appendChild = function (c) { if (c.id) ELS[c.id] = c; this.children.push(c); };
global.window = {
  getSelection: () => selection, innerWidth: 900, scrollY: 0,
  addEventListener() {}, matchMedia: () => ({ matches: false, addEventListener() {} }), scrollTo() {},
  location: { protocol: "file:", hostname: "", hash: "" },
};
global.getSelection = () => selection;
global.location = window.location;
global.addEventListener = () => {};
global.matchMedia = window.matchMedia;
global.localStorage = { _d: {}, getItem(k) { return this._d[k] ?? null; }, setItem(k, v) { this._d[k] = String(v); }, removeItem(k) { delete this._d[k]; } };
global.history = { replaceState() {}, pushState() {} };
let lastAudio = null;
global.Audio = function (src) { lastAudio = { src, play() {}, pause() {}, style: {} }; return lastAudio; };
global.navigator = { userAgent: "node" };
global.speechSynthesis = { speak() {}, cancel() {}, getVoices: () => [] };
window.speechSynthesis = global.speechSynthesis;
global.SpeechSynthesisUtterance = function (t) { this.text = t; };

// data.js / audio.js / images.js 를 실제로 읽어 전역에 올린다
for (const f of ["data.js", "images.js", "audio.js"]) {
  eval(fs.readFileSync(path + f, "utf8").replace(/^const /gm, "var ").replace(/^let /gm, "var "));
}
// 팝업 마크업은 index.html 본문에 있으므로 스텁에 미리 등록해 둔다
ELS.clModal = mkEl("div");
ELS.clBack = mkEl("div");
ELS.clBack.classList = { _c: new Set(), add(x){this._c.add(x)}, remove(x){this._c.delete(x)}, contains(x){return this._c.has(x)} };

// 인라인 스크립트: const/let → var (eval 스코프 문제 회피)
eval(inline.replace(/^const /gm, "var ").replace(/^let /gm, "var "));

// ── 검증
const ok = [], bad = [];
const t = (name, cond, extra = "") => (cond ? ok : bad).push(name + (extra ? " → " + extra : ""));
const mkRange = (text) => ({ text, getBoundingClientRect: () => ({ left: 100, top: 200, width: 300, height: 50 }) });
const pop = () => document.getElementById("selPop");
const sel = (txt) => { selection.addRange(mkRange(txt)); showSelSpeak(); };

// 1) 아랍어를 고르면 팝업이 뜬다
sel("هَلْ هَذَا بَيْتٌ كَبِيرٌ");
t("아랍어 선택 → 팝업 생성", !!pop());
t("아랍어 선택 → 팝업 표시", pop().style.display === "block", pop().style.display);
t("발음 버튼 있음", /sp-say/.test(pop().innerHTML));

// 2) 한국어만 고르면 숨는다
sel("한국어 문장입니다");
t("한국어 선택 → 숨김", pop().style.display === "none", pop().style.display);

// 3) 선택 해제 → 숨김
sel("رِجَالٌ"); selection.removeAllRanges(); showSelSpeak();
t("선택 해제 → 숨김", pop().style.display === "none");

// ── 사전
const meaning = (arabic) => { const h = lookupAr(arabic); return h ? h.w.ko + (h.kind ? "(" + h.kind + ")" : "") : null; };
t("기본형 조회 بَيْتٌ", meaning("بَيْتٌ") === "집", meaning("بَيْتٌ"));
t("하라카 없어도 조회 بيت", meaning("بيت") === "집", meaning("بيت"));
t("한정관사 붙은 형태 اَلْبَيْتُ", meaning("اَلْبَيْتُ") === "집", meaning("اَلْبَيْتُ"));
t("전치사 붙은 형태 فِي الْبَيْتِ 중 الْبَيْتِ", meaning("الْبَيْتِ") === "집", meaning("الْبَيْتِ"));
t("복수형 조회 بُيُوتٌ", (meaning("بُيُوتٌ") || "").startsWith("집"), meaning("بُيُوتٌ"));
t("복수형은 복수형이라 표시", (lookupAr("بُيُوتٌ") || {}).kind === "복수형", (lookupAr("بُيُوتٌ") || {}).kind);
t("여성형 조회", (lookupAr("مُعَلِّمَةٌ") || {}).kind === "여성형", JSON.stringify(lookupAr("مُعَلِّمَةٌ") && lookupAr("مُعَلِّمَةٌ").w.ko));
t("모르는 말은 null", meaning("زززز") === null, meaning("زززز"));

// 4) 단어 하나를 끌면 팝업에 뜻이 나온다
sel("اَلْبَيْتُ");
t("단어 드래그 → 뜻 표시", /sp-hit/.test(pop().innerHTML) && /집/.test(pop().innerHTML));
t("발음기호도 같이 표시", /bayt/i.test(pop().innerHTML), pop().innerHTML.slice(0, 200));

// 5) 문장을 통째로 끌면 아는 단어들을 모아 보여준다 (최대 4개)
sel("هَذَا بَيْتٌ كَبِيرٌ وَجَمِيلٌ");
const hitCount = (pop().innerHTML.match(/sp-hit/g) || []).length;
t("문장 드래그 → 아는 단어 여러 개", hitCount >= 2 && hitCount <= 4, "hits=" + hitCount);

// 6) 단어장에 없으면 안내 문구
sel("زززز ززز");
t("모르는 말 → 안내 문구", /sp-none/.test(pop().innerHTML));
t("모르는 말이어도 발음 버튼은 남음", /sp-say/.test(pop().innerHTML));

// 7) 발음 버튼을 누르면 고른 텍스트가 그대로 TTS로 간다
let spoken = null;
window.speechSynthesis.speak = global.speechSynthesis.speak = (u) => { spoken = u.text; };
sel("بَيْتٌ كَبِيرٌ");
pop().onclick({ stopPropagation() {}, target: { closest: () => null } });
t("발음 버튼 → 고른 조각만 읽음", spoken === "بَيْتٌ كَبِيرٌ", JSON.stringify(spoken));

// 8) 뜻 줄을 누르면 그 단어의 녹음을 재생한다
let played = null;
global.Audio = function (src) { played = src; return { play() {}, pause() {}, style: {} }; };
sel("اَلْبَيْتُ");
pop().onclick({ stopPropagation() {}, target: { closest: (s) => (s === ".sp-hit" ? { dataset: { id: "bayt" } } : null) } });
t("뜻 줄 클릭 → 그 단어 녹음 재생", played && /\/bayt\.mp3$/.test(played), String(played));

// 9) 화면 밖으로 안 나간다
selection.addRange({ text: "رِجَالٌ", getBoundingClientRect: () => ({ left: 880, top: 300, width: 40, height: 40 }) }); showSelSpeak();
t("오른쪽 끝에서도 화면 안", parseFloat(pop().style.left) + (pop().offsetWidth || 220) <= 900, pop().style.left);
selection.addRange({ text: "رِجَالٌ", getBoundingClientRect: () => ({ left: -20, top: 5, width: 30, height: 30 }) }); showSelSpeak();
t("위쪽이 좁으면 아래로 붙음", parseFloat(pop().style.top) >= 5, pop().style.top);

// 10) 드래그 중에는 카드가 안 뒤집힌다
ELS.cardBack = mkEl("div");
sel("بَيْتٌ");
const before = flipped; flipCard();
t("드래그 중 카드 안 뒤집힘", flipped === before, before + "→" + flipped);
selection.removeAllRanges(); flipCard();
t("선택 없으면 정상적으로 뒤집힘", flipped !== before, before + "→" + flipped);

// 11) 원문은 건드리지 않는다 (표시용만)
t("VOCAB 원문 그대로", VOCAB.find(w => w.id === "bayt").ar === "بَيْتٌ");

// ── 읽어주는 속도
let uttered = null;
// 앞의 "뜻 줄 클릭" 검증에서 Audio 스텁을 갈아끼웠으므로 다시 계측용으로 설치한다
global.Audio = function (src) { lastAudio = { src, play() {}, pause() {}, style: {} }; return lastAudio; };
window.speechSynthesis.speak = global.speechSynthesis.speak = (u) => { uttered = u; };

localStorage.setItem("arRate", "1");
t("기본 속도는 보통", getRate() === 1 && rateLabel() === "🔊 속도 보통", rateLabel());

cycleRate();
t("한 번 누르면 0.85배", getRate() === 0.85, String(getRate()));
t("라벨도 바뀜", /0\.85배/.test(rateLabel()), rateLabel());
cycleRate(); t("두 번 → 0.7배", getRate() === 0.7, String(getRate()));
cycleRate(); t("세 번 → 0.6배", getRate() === 0.6, String(getRate()));
cycleRate(); t("네 번 → 다시 보통", getRate() === 1, String(getRate()));

// 문장 읽기에 속도가 걸린다
localStorage.setItem("arRate", "0.6");
uttered = null; sayLine("هَذَا بَيْتٌ كَبِيرٌ");
t("문장: 느리게 설정하면 발화속도 내려감", uttered && Math.abs(uttered.rate - 0.85 * 0.6) < 1e-9, uttered && String(uttered.rate));
t("문장: 원문 그대로 읽음", uttered && uttered.text === "هَذَا بَيْتٌ كَبِيرٌ");
localStorage.setItem("arRate", "1");
uttered = null; sayLine("هَذَا بَيْتٌ");
t("문장: 보통이면 0.85", uttered && Math.abs(uttered.rate - 0.85) < 1e-9, uttered && String(uttered.rate));

// 녹음 재생에도 걸린다
localStorage.setItem("arRate", "0.7");
lastAudio = null; sayAr("bayt", "بَيْتٌ");
t("녹음: 느리게 설정하면 재생속도 내려감", lastAudio && Math.abs(lastAudio.playbackRate - 0.7) < 1e-9, lastAudio && String(lastAudio.playbackRate));
localStorage.setItem("arRate", "1");
lastAudio = null; sayAr("bayt", "بَيْتٌ");
t("녹음: 보통이면 등속", lastAudio && lastAudio.playbackRate === 1, lastAudio && String(lastAudio.playbackRate));

// 너무 느려 소리가 죽는 구간은 막는다
localStorage.setItem("arRate", "0.6");
lastAudio = null; sayAr("bayt", "بَيْتٌ", 0.5);
t("재생속도 0.5 아래로 안 내려감", lastAudio && lastAudio.playbackRate >= 0.5, lastAudio && String(lastAudio.playbackRate));

// 운전 모드는 자체 속도가 있어 전역 배속을 또 걸지 않는다
localStorage.setItem("arRate", "0.6");
lastAudio = null; sayAr("bayt", "بَيْتٌ", 0.85, null, null, true);
t("운전 모드는 전역 배속 제외", lastAudio && lastAudio.playbackRate === 1, lastAudio && String(lastAudio.playbackRate));
localStorage.setItem("arRate", "1");

// 범례 바에 속도 버튼이 있다
t("범례 바에 속도 버튼", /data-rate/.test(hlLegend()) && /속도/.test(hlLegend()));

// 드래그 팝업의 발음도 같은 속도를 따른다
localStorage.setItem("arRate", "0.6");
sel("بَيْتٌ كَبِيرٌ");
uttered = null;
pop().onclick({ stopPropagation() {}, target: { closest: () => null } });
t("드래그 발음도 속도 반영", uttered && Math.abs(uttered.rate - 0.85 * 0.6) < 1e-9, uttered && String(uttered.rate));
localStorage.setItem("arRate", "1");


// ── 화면에 떠 있는 속도 버튼
const fab = () => document.getElementById("rateFab");
localStorage.setItem("arRate", "1");

currentView = "lesson"; syncRateFab();
t("교재 복습에서 떠 있음", fab() && fab().style.display === "block", fab() && fab().style.display);
t("떠 있는 버튼도 속도 라벨", /속도/.test(fab().textContent), fab().textContent);
t("보통일 땐 강조 없음", fab().className === "", fab().className);

fab().onclick();
t("눌러서 느려짐", getRate() === 0.85, String(getRate()));
t("느릴 땐 강조 표시", fab().className === "slow", fab().className);
t("라벨도 따라 바뀜", /0\.85배/.test(fab().textContent), fab().textContent);

currentView = "home"; syncRateFab();
t("홈에서는 안 뜸", fab().style.display === "none", fab().style.display);
currentView = "drive"; syncRateFab();
t("운전 모드에서는 안 뜸 (자체 속도 있음)", fab().style.display === "none", fab().style.display);
currentView = "phrases"; syncRateFab();
t("회화에서도 뜸", fab().style.display === "block", fab().style.display);
t("화면을 옮겨도 설정은 유지", getRate() === 0.85 && fab().className === "slow", String(getRate()));
localStorage.setItem("arRate", "1");


// ── 형태별 보기 / 변경 내역 / 복수형 퀴즈
t("복수형 전부 plPat 있음", VOCAB.filter(w=>w.pl).every(w=>w.plPat), String(VOCAB.filter(w=>w.pl&&!w.plPat).map(w=>w.id)));
const pats=new Set(VOCAB.filter(w=>w.pl).map(w=>w.plPat));
t("모든 plPat 이 화면 순서에 들어있음", [...pats].every(p=>PL_PAT_ORDER.includes(p)), [...pats].filter(p=>!PL_PAT_ORDER.includes(p)).join(","));
t("모든 plPat 에 설명 있음", [...pats].every(p=>PL_PAT_NOTE[p]), [...pats].filter(p=>!PL_PAT_NOTE[p]).join(","));

currentView="forms"; views.forms();
const fh=ELS["#main"].innerHTML;
t("형태별 보기: 단어 수 표시", new RegExp(VOCAB.filter(w=>w.pl).length+"개").test(fh), String(VOCAB.filter(w=>w.pl).length));
t("형태별 보기: مَفَاعِلُ 묶음 나옴", fh.indexOf("مَفَاعِلُ")>=0);
t("형태별 보기: 학교→학교들 한 줄", /مَدَارِسُ/.test(fh));
t("형태별 보기: 줄마다 복수형 녹음 재생", /sayAr\('madrasa_pl'/.test(fh));
t("형태별 보기: 퀴즈 버튼", /startQuiz\('pl'\)/.test(fh));

// 변경 내역
localStorage.removeItem("seenVer");
ELS.verBtn=mkEl("button"); ELS.verNum=mkEl("span"); ELS["#main"]=mkEl("div");
syncVerBadge();
t("처음엔 새 버전 표시", ELS.verBtn.className==="new", ELS.verBtn.className);
t("버전 숫자 표시", ELS.verNum.textContent===VERSION, ELS.verNum.textContent);
currentView="whatsnew"; views.whatsnew();
const ch=ELS["#main"].innerHTML;
t("변경 내역: 최신 항목에 NEW", /cl-new/.test(ch));
t("변경 내역: 항목 5개 전부", (ch.match(/cl-head/g)||[]).length===CHANGELOG.length, String((ch.match(/cl-head/g)||[]).length));
syncVerBadge();
t("보고 나면 점이 사라짐", ELS.verBtn.className==="", ELS.verBtn.className);
t("본 버전이 저장됨", localStorage.getItem("seenVer")===VERSION);

// 복수형 퀴즈
startQuiz("pl");
t("복수형 퀴즈 12문제", quizState.items.length===12, String(quizState.items.length));
t("복수형 퀴즈는 복수형 있는 단어만", quizState.items.every(w=>w.pl));
renderQuiz();
const qh=ELS["#main"].innerHTML;
t("복수형 퀴즈: 보기 4개", (qh.match(/class="choice"/g)||[]).length>=4, String((qh.match(/class="choice"/g)||[]).length));


// ── 제3과
const L3=LESSONS.find(l=>l.id==="L3");
t("제3과 있음", !!L3);
t("제3과 절 수", L3.sections.length===15, String(L3.sections.length));
t("절이 참조하는 단어가 전부 단어장에 있음",
  L3.sections.flatMap(s=>s.words||[]).every(w=>VOCAB.some(v=>v.id===w)),
  L3.sections.flatMap(s=>s.words||[]).filter(w=>!VOCAB.some(v=>v.id===w)).join(","));
t("절이 선언한 sec 마다 예문이 있음",
  L3.sections.filter(s=>s.sec).every(s=>EXAMPLES.some(e=>e.sec===s.sec)),
  L3.sections.filter(s=>s.sec&&!EXAMPLES.some(e=>e.sec===s.sec)).map(s=>s.id).join(","));
t("제3과 예문 168개", EXAMPLES.filter(e=>e.sec&&e.sec.startsWith("L3")).length===168,
  String(EXAMPLES.filter(e=>e.sec&&e.sec.startsWith("L3")).length));
currentView="lesson"; views.lesson("L3.5");
const lh=ELS["#main"].innerHTML;
t("연결형 절이 열림", /연결형/.test(lh));
t("연결형 규칙에 탄윈 설명", /탄윈/.test(lh));
t("연결형 예시 بَيْتُ الرَّجُلِ", lh.indexOf("بَيْتُ الرَّجُلِ")>=0);
views.lesson("L3.7");
t("특정화 절에 비한정 예시", ELS["#main"].innerHTML.indexOf("حِذَاءُ طِفْلٍ")>=0);
startQuiz("sent2ko","L3.6");
t("연결형 절별 퀴즈", quizState.items.every(e=>e.sec==="L3.6"), String(quizState.items.length));
// 새 단어 무결성
const n3=VOCAB.filter(w=>w.date==="2026-09-30");
t("9/30 신규 25개", n3.length===25, String(n3.length));
t("신규 단어 전부 ar·ko·roman·pos 있음", n3.every(w=>w.ar&&w.ko&&w.roman&&w.pos),
  n3.filter(w=>!(w.ar&&w.ko&&w.roman&&w.pos)).map(w=>w.id).join(","));
t("복수형 있으면 plPat 도 있음", VOCAB.filter(w=>w.pl).every(w=>w.plPat),
  VOCAB.filter(w=>w.pl&&!w.plPat).map(w=>w.id).join(","));


// ── 교재 표
const sec1=LESSONS.find(l=>l.id==="L3").sections.find(s=>s.id==="L3.1");
const sec2=LESSONS.find(l=>l.id==="L3").sections.find(s=>s.id==="L3.2");
t("독립 인칭대명사 표 있음", !!sec1.table);
t("접미 인칭대명사 표 있음", !!sec2.table);
t("두 표의 열 구성이 같음", JSON.stringify(sec1.table.cols)===JSON.stringify(sec2.table.cols));
[sec1,sec2].forEach((sx,n)=>{
  const T=sx.table;
  t(`표${n+1}: 3행(단수·쌍수·복수)`, T.rows.length===3, String(T.rows.length));
  t(`표${n+1}: 모든 행의 칸 수가 열 수와 같음`,
    T.rows.every(r=>r.cells.length===T.cols.length),
    T.rows.map(r=>r.cells.length).join(","));
  t(`표${n+1}: 빈 칸 없음`, T.rows.every(r=>r.cells.every(c=>c&&c.trim())));
});
t("독립형 표에 هُوَ 가 첫 칸", sec1.table.rows[0].cells[0]==="هُوَ", sec1.table.rows[0].cells[0]);
t("1인칭 쌍수 자리가 نَحْنُ", sec1.table.rows[1].cells[4]==="نَحْنُ", sec1.table.rows[1].cells[4]);
t("접미형 3인칭 쌍수가 양쪽 같음", sec2.table.rows[1].cells[0]===sec2.table.rows[1].cells[1]);

currentView="lesson"; views.lesson("L3.1");
const th=ELS["#main"].innerHTML;
t("표가 화면에 그려짐", /table class="gram"/.test(th));
t("표가 RTL", /dir="rtl"/.test(th));
t("표 칸을 누르면 발음", /<td onclick="sayLine\(/.test(th));
t("표에 가로 스크롤 래퍼", /tbl-wrap/.test(th));
t("열 머리글 اَلْغَائِبُ", th.indexOf("اَلْغَائِبُ")>=0);
t("행 머리글 اَلْمُثَنَّى", th.indexOf("اَلْمُثَنَّى")>=0);

// 비사실 연결형
views.lesson("L3.8");
const nh=ELS["#main"].innerHTML;
t("비사실 연결형 절 열림", /비사실 연결형/.test(nh));
t("حَسَنُ الْوَجْهِ 예시", nh.indexOf("حَسَنُ الْوَجْهِ")>=0);
t("수식/술어 대비 예시", nh.indexOf("اَلْوَلَدُ الْحَسَنُ الْوَجْهِ")>=0 && nh.indexOf("اَلْوَلَدُ حَسَنُ الْوَجْهِ")>=0);
t("유제7 10문장", EXAMPLES.filter(e=>e.sec==="L3.8").length===10, String(EXAMPLES.filter(e=>e.sec==="L3.8").length));
t("제3과 15절", LESSONS.find(l=>l.id==="L3").sections.length===15);


// ── 업데이트 팝업
const popOpen=()=>ELS.clBack.classList.contains("on");

localStorage.removeItem("seenVer"); localStorage.removeItem("clSnooze");
maybeShowWhatsNew();
t("새 버전이면 들어올 때 뜬다", popOpen());
t("팝업에 최신 항목 제목", ELS.clModal.innerHTML.indexOf(CHANGELOG[0].title)>=0);
t("팝업에 버전·날짜", new RegExp("v"+CHANGELOG[0].v).test(ELS.clModal.innerHTML));
t("항목 전부 들어감", CHANGELOG[0].items.every(i=>ELS.clModal.innerHTML.indexOf(i)>=0));
t("버튼 두 개", /m-snooze/.test(ELS.clModal.innerHTML) && /m-ok/.test(ELS.clModal.innerHTML));
t("지난 내역 링크", /go\('whatsnew'\)/.test(ELS.clModal.innerHTML));

// 오늘은 그만 보기
snoozeWhatsNew();
t("그만 보기 → 닫힘", !popOpen());
t("그만 보기 → 날짜 저장", localStorage.getItem("clSnooze")===new Date().toISOString().slice(0,10));
maybeShowWhatsNew();
t("같은 날 다시 들어오면 안 뜸", !popOpen());
t("그만 보기는 '확인'이 아니다 (배지는 그대로 새 버전)", seenVer()!==VERSION, seenVer());
localStorage.setItem("clSnooze","2000-01-01");
maybeShowWhatsNew();
t("날짜가 바뀌면 다시 뜸", popOpen());

// 확인했어요
readWhatsNew();
t("확인 → 닫힘", !popOpen());
t("확인 → 버전 저장", seenVer()===VERSION);
localStorage.removeItem("clSnooze");
maybeShowWhatsNew();
t("확인한 뒤엔 안 뜸", !popOpen());

// 닫기만 하면 다음에 또 뜬다
localStorage.removeItem("seenVer");
maybeShowWhatsNew(); t("미확인이면 다시 뜸", popOpen());
closeWhatsNew();
t("그냥 닫으면 상태 안 바뀜", !popOpen() && seenVer()!==VERSION);
maybeShowWhatsNew(); t("그냥 닫았으면 다음에 또 뜸", popOpen());
closeWhatsNew(); localStorage.setItem("seenVer",VERSION);


// ── 어근별 보기
const withRoot=VOCAB.filter(w=>w.root);
t("어근 317개 단어에 붙음", withRoot.length===317, String(withRoot.length));
t("어근 있으면 뜻풀이도 있음", withRoot.every(w=>w.rootKo), withRoot.filter(w=>!w.rootKo).map(w=>w.id).join(","));
t("어근은 자음 사이 공백 형식", withRoot.every(w=>/^[\u0600-\u06FF]( [\u0600-\u06FF]){2,3}$/.test(w.root)),
  withRoot.filter(w=>!/^[\u0600-\u06FF]( [\u0600-\u06FF]){2,3}$/.test(w.root)).map(w=>w.id+":"+w.root).join(","));
t("같은 어근은 뜻풀이도 같음",
  (()=>{const m={};return withRoot.every(w=>{if(m[w.root]&&m[w.root]!==w.rootKo)return false;m[w.root]=w.rootKo;return true;})})());
t("대명사·전치사에는 어근 없음",
  VOCAB.filter(w=>["대명사","전치사","의문사","답변","지시어"].includes(w.pos)).every(w=>!w.root));

const G=rootGroups();
t("어근 묶음이 큰 것부터", G[0].words.length>=G[G.length-1].words.length);
t("ك ت ب 에 6개", G.find(g=>g.root==="ك ت ب").words.length===6, String(G.find(g=>g.root==="ك ت ب").words.length));

currentView="roots"; localStorage.setItem("rootFilter","shared"); rootFilter="shared"; views.roots();
const rh=ELS["#main"].innerHTML;
t("어근 화면: 설명 문구", /어근/.test(rh));
t("어근 화면: ك ت ب 묶음", rh.indexOf("ك ت ب")>=0);
t("어근 화면: 도서관이 같이 나옴", /도서관/.test(rh));
t("어근 화면: 줄을 누르면 발음", /sayAr\('kitaab'/.test(rh));
t("어근 화면: 복수형도 같이", /مَكَاتِبُ/.test(rh));
t("같은 어근끼리 필터는 1개짜리 제외", !/>1개</.test(rh));

setRootFilter("all"); const rAll=ELS["#main"].innerHTML;
t("전체 필터는 1개짜리도 포함", /1개/.test(rAll));
t("필터가 저장됨", localStorage.getItem("rootFilter")==="all");

views.roots("ك ت ب");
const one=ELS["#main"].innerHTML;
t("어근 하나만 보기", (one.match(/cl-head/g)||[]).length===1, String((one.match(/cl-head/g)||[]).length));
t("어근 하나만 보기에 돌아가기 버튼", /go\('roots'\)/.test(one));

// 카드 뒷면·단어장의 어근 칩
deck=[VOCAB.find(w=>w.id==="kitaab")]; deckIdx=0; flipped=true;
ELS.cardBack=mkEl("div"); renderCard();
t("카드 뒷면에 어근 칩", /root-chip/.test(ELS["#main"].innerHTML));
t("어근 칩을 누르면 어근 화면", /go\('roots','ك ت ب'\)/.test(ELS["#main"].innerHTML));
setRootFilter("shared");


// ── 2.3~2.5
["L3.9","L3.10","L3.11"].forEach(id=>{
  const sx=LESSONS.find(l=>l.id==="L3").sections.find(s=>s.id===id);
  t(id+" 있음", !!sx);
  t(id+" 예문 10개", EXAMPLES.filter(e=>e.sec===id).length===10, String(EXAMPLES.filter(e=>e.sec===id).length));
});
currentView="lesson"; views.lesson("L3.9");
const h9=ELS["#main"].innerHTML;
t("2.3: 격만 다른 두 문장이 같이 나옴",
  h9.indexOf("بَيْتُ الْوَزِيرِ الْجَدِيدِ")>=0 && h9.indexOf("بَيْتُ الْوَزِيرِ الْجَدِيدُ")>=0);
views.lesson("L3.10");
const h10=ELS["#main"].innerHTML;
t("2.4: 여섯 용법 설명", /소유/.test(h10) && /재료/.test(h10) && /합성 형용사/.test(h10));
t("2.4 예문에 용법 표시", EXAMPLES.filter(e=>e.sec==="L3.10").every(e=>/\[.+\]/.test(e.ko)));
views.lesson("L3.11");
const h11=ELS["#main"].innerHTML;
t("2.5: ن 탈락 설명", /ن/.test(h11) && /떨어진다/.test(h11));
t("2.5: يَدَا الْوَلَدِ 예시", h11.indexOf("يَدَا الْوَلَدِ")>=0);
// 새 단어
const n10=VOCAB.filter(w=>w.date==="2026-10-09");
t("10/9 신규 40개", n10.length===40, String(n10.length));
t("신규 전부 어근 있음", n10.every(w=>w.root), n10.filter(w=>!w.root).map(w=>w.id).join(","));
t("كِتَابَةٌ 가 ك ت ب 에 합류", VOCAB.find(w=>w.id==="kitaaba").root==="ك ت ب");


// ── 2.6 연결형과 지시사
const s12=LESSONS.find(l=>l.id==="L3").sections.find(x=>x.id==="L3.12");
t("L3.12 있음", !!s12);
t("유제11 8문장", EXAMPLES.filter(e=>e.sec==="L3.12").length===8, String(EXAMPLES.filter(e=>e.sec==="L3.12").length));
currentView="lesson"; views.lesson("L3.12");
const h12=ELS["#main"].innerHTML;
t("지시사 위치 대비가 둘 다 나옴",
  h12.indexOf("سَيَّارَةُ هٰذَا الْمُدَرِّسِ")>=0 && h12.indexOf("سَيَّارَةُ الْمُدَرِّسِ هٰذِهِ")>=0);
t("규칙에 '위치가 곧 뜻'", /위치가 <b>곧 뜻<\/b>|위치가 곧 뜻/.test(h12.replace(/<b>|<\/b>/g,"")));
t("لِ 로 잇는 예시", h12.indexOf("لِلْبَيْتِ الْجَدِيدِ")>=0);
t("사람 복수 هٰؤُلَاءِ", h12.indexOf("هٰؤُلَاءِ")>=0);
const n16=VOCAB.filter(w=>w.date==="2026-10-16");
t("10/16 신규 9개", n16.length===9, String(n16.length));
t("지시어 네 개 모두 있음",
  ["haadhaa","haadhihi","haaulaai","dhaalika"].every(i=>VOCAB.some(w=>w.id===i)));
t("رَئِيسٌ 가 ر أ س 식구", VOCAB.find(w=>w.id==="raiis").root==="ر أ س");
t("مَجْمَعٌ 가 ج م ع 식구", VOCAB.find(w=>w.id==="majma").root==="ج م ع");


// ── 제3과 마무리
const L3f=LESSONS.find(l=>l.id==="L3");
t("제3과 sub 가 완료로", /완료/.test(L3f.sub), L3f.sub);
["L3.13","L3.14","L3.15"].forEach(id=>t(id+" 있음", !!L3f.sections.find(x=>x.id===id)));
const s13=L3f.sections.find(x=>x.id==="L3.13");
t("ذُو 변화표 있음", !!s13.table);
t("ذُو 표 3행(주·소유·목적격)", s13.table.rows.length===3, String(s13.table.rows.length));
t("ذُو 표 6열(단·쌍·복 × 남녀)", s13.table.cols.length===6, String(s13.table.cols.length));
t("ذُو 표 칸이 전부 채워짐", s13.table.rows.every(r=>r.cells.length===6 && r.cells.every(c=>c&&c.trim())));
t("주격 단수 남이 ذُو", s13.table.rows[0].cells[0]==="ذُو", s13.table.rows[0].cells[0]);
t("주격 단수 여가 ذَاتُ", s13.table.rows[0].cells[1]==="ذَاتُ", s13.table.rows[0].cells[1]);
t("연습 37문장", EXAMPLES.filter(e=>e.sec==="L3.15").length===37, String(EXAMPLES.filter(e=>e.sec==="L3.15").length));
t("한정 세 경우 3문장", EXAMPLES.filter(e=>e.sec==="L3.14").length===3);
currentView="lesson"; views.lesson("L3.13");
const h13=ELS["#main"].innerHTML;
t("다섯 명사 절에 표가 그려짐", /table class="gram"/.test(h13));
t("أَبُو / أَبَا / أَبِي 예시", h13.indexOf("أَبُو / أَبَا / أَبِي الْوَلَدِ")>=0);
views.lesson("L3.14");
t("한정 세 경우 규칙", /정관사/.test(ELS["#main"].innerHTML));
views.lesson("L3.15");
t("연습 절이 열림", /연습/.test(ELS["#main"].innerHTML));
const n25=VOCAB.filter(w=>w.date==="2026-10-25");
t("10/25 신규 20개", n25.length===20, String(n25.length));
t("지명 빼고 전부 어근 있음", n25.filter(w=>w.pos!=="지명").every(w=>w.root),
  n25.filter(w=>w.pos!=="지명"&&!w.root).map(w=>w.id).join(","));
t("نُفُوذٌ 가 نَافِذَةٌ 와 같은 어근", VOCAB.find(w=>w.id==="nufuudh").root===VOCAB.find(w=>w.id==="naafidha").root);
t("مُدِيرٌ 가 دَارٌ 와 같은 어근", VOCAB.find(w=>w.id==="mudiir").root===VOCAB.find(w=>w.id==="daar").root);


// ── 교재 단어장 대조 결과
const BOOK3 = {
  jadiid:"جُدُدٌ", saiid:"سُعَدَاءُ", kariim:"كُرَمَاءُ", qawiyy:"أَقْوِيَاءُ", qadiim:"قُدَمَاءُ",
  haqiiba:"حَقَائِبُ", raiis:"رُؤَسَاءُ", wajh:"وُجُوهٌ", fasl:"فُصُولٌ", thawb:"ثِيَابٌ",
  rijl:"أَرْجُلٌ", lahm:"لُحُومٌ", faqiir:"فُقَرَاءُ", shubbaak:"شَبَابِيكُ", qasiir:"قِصَارٌ",
  qita:"قِطَعٌ", maqhan:"مَقَاهٍ", qarya:"قُرًى", daftar:"دَفَاتِرُ", hidhaa:"أَحْذِيَةٌ",
  majma:"مَجَامِعُ", madkhal:"مَدَاخِلُ", miinaa:"مَوَانِئُ", daiif:"ضُعَفَاءُ",
  qamiis:"قُمْصَانٌ", lugha:"لُغَاتٌ",
};
const plBad = Object.entries(BOOK3).filter(([id,pl]) => (VOCAB.find(w=>w.id===id)||{}).pl !== pl);
t("교재가 준 복수형이 전부 들어감", plBad.length===0,
  plBad.map(([id,pl])=>id+":"+((VOCAB.find(w=>w.id===id)||{}).pl||"없음")).join(" "));
["qaliil","samia","madaha"].forEach(id=>t("단어장 보충 "+id, VOCAB.some(w=>w.id===id)));
t("복수형 99개", VOCAB.filter(w=>w.pl).length===99, String(VOCAB.filter(w=>w.pl).length));
t("보충 단어도 연습 절에 연결", ["qaliil","samia","madaha"].every(i =>
  LESSONS.find(l=>l.id==="L3").sections.find(x=>x.id==="L3.15").words.includes(i)));
t("VOCAB 400개", VOCAB.length===400, String(VOCAB.length));


// ── 변형된 형태 분석 (화면에서 드래그했을 때)
const ana = (ar) => { const h = lookupAr(ar); return h ? h.w.id + (h.notes&&h.notes.length ? " ["+h.notes.join("+")+"]" : "") : null; };
const CASES = [
  ["قِسْمِنَا", "qism", "우리의"],              // 사용자가 드래그했다 실패한 그 형태
  ["مُدَرِّسُو", "mudarris", "남성 복수"],
  ["مُوَظَّفُو", "muwazzaf", "남성 복수"],
  ["عَيْنَا", "ayn", "쌍수"],
  ["يَدَاكَ", "yad", "너의"],
  ["يَدَايَ", "yad", "나의"],
  ["بَيْتُهَا", "bayt", "그녀의"],
  ["اِسْمُكَ", "ism", "너의"],
  ["مَدْرَسَتُهُمْ", "madrasa", "그들의"],
  ["شَنْطَتُكَ", "shanta", "너의"],
  ["مُعَلِّمُوكَ", "muallim", "너의"],
  ["بُيُوتُنَا", "bayt", "우리의"],
  ["لِلْبَيْتِ", "bayt", "전치사"],
  ["وَالْمُدَرِّسُ", "mudarris", "정관사"],
  ["اَلْأَقْسَامُ", "qism", null],
];
CASES.forEach(([ar, id, note]) => {
  const h = lookupAr(ar);
  t("드래그 " + ar + " → " + id, h && h.w.id === id, h ? h.w.id : "못찾음");
  if (note) t("   붙은 것 표시: " + note, h && (h.notes||[]).join("+").includes(note), h ? (h.notes||[]).join("+") : "-");
});
t("원형 그대로는 설명이 안 붙음", (lookupAr("بَيْتٌ").notes||[]).length===0);
t("짧은 말을 과하게 깎지 않음 — هُنَا", lookupAr("هُنَا").w.id==="hunaa", lookupAr("هُنَا").w.id);
t("كُرْسِيٌّ 가 ي 로 안 깎임", lookupAr("كُرْسِيٌّ").w.id==="kursiyy", lookupAr("كُرْسِيٌّ").w.id);
t("모르는 말은 여전히 null", lookupAr("زززز")===null);

// 팝업에 설명이 실제로 그려지는지
sel("قِسْمِنَا");
const ph = pop().innerHTML;
t("팝업에 원형 قِسْمٌ", ph.indexOf("قِسْمٌ")>=0);
t("팝업에 '우리의' 설명", /우리의/.test(ph));
t("팝업에 어근도 같이", /sp-root/.test(ph));


// ── 단어장 목록 체크: ⭐안외워짐 / 🏆아는 단어 (수동 체크가 자동 판정을 덮어쓴다)
localStorage.removeItem("known"); localStorage.removeItem("wordstats"); localStorage.removeItem("starred");
_known = null;
const KW = VOCAB[0].id;
t("처음엔 새 단어", statusOf(KW) === "new", statusOf(KW));

toggleKnown(KW);                      // 손으로 체크
t("손으로 체크하면 아는 단어", statusOf(KW) === "known", statusOf(KW));
t("known 세트에 저장됨", getSet("known").has(KW));

toggleKnown(KW);                      // 해제
t("다시 누르면 해제", statusOf(KW) === "new", statusOf(KW));

// 자동 판정(연속 3회)도 그대로 살아있다
bump(KW, true); bump(KW, true); bump(KW, true);
t("연속 3회 정답 → 아는 단어", statusOf(KW) === "known", statusOf(KW));

// 손으로 체크해둔 단어를 카드에서 틀리면 체크가 풀려서 다시 돈다
localStorage.removeItem("wordstats"); localStorage.removeItem("known"); _known = null;
toggleKnown(KW);
t("체크 상태 확인", statusOf(KW) === "known");
bump(KW, false);
t("틀리면 수동 체크가 풀린다", statusOf(KW) !== "known", statusOf(KW));
t("   known 세트에서도 빠짐", !getSet("known").has(KW));

// ⭐ 안외워짐 토글
t("처음엔 별 없음", !getSet("starred").has(KW));
toggleStarAt(KW);
t("toggleStarAt → 별 붙음", getSet("starred").has(KW));
toggleStarAt(KW);
t("한 번 더 → 별 빠짐", !getSet("starred").has(KW));

// skipKnown 필터가 수동 체크한 단어도 걸러내는지
localStorage.removeItem("known"); _known = null;
const two = VOCAB.slice(0, 2).map(w => w.id);
toggleKnown(two[0]);
wordFilter = { pos: "", starOnly: false, skipKnown: true };
const kept = applyFilter(VOCAB.slice(0, 2)).map(w => w.id);
t("🏆 아는 단어 제외 → 체크한 건 사라짐", !kept.includes(two[0]) && kept.includes(two[1]), kept.join(","));
wordFilter = { pos: "", starOnly: false, skipKnown: false };
localStorage.removeItem("known"); localStorage.removeItem("wordstats"); localStorage.removeItem("starred"); _known = null;

// ── 음성 커버리지: VOCAB 에 있는데 녹음이 없는 단어가 생기면 여기서 걸린다
// (단어를 추가하고 음성 생성을 잊는 실수가 이 앱에서 다섯 번 반복됐다 — 그래서 테스트로 고정한다)
// 2026-12-08: 제4과 3~4장·연습 단어 27개는 녹음이 아직 없다. 음성 생성 도구에
// 목록형 인자를 넘길 수 없는 세션에서 추가했기 때문이다 (앱은 기기 TTS 로 폴백한다).
// 녹음이 들어오면 audio.js 의 AUDIO 에 id 를 넣고 이 목록에서 지운다.
const PENDING_AUDIO = new Set([
  "umar", "mahmuud", "ahmar", "ahmar_f", "ahmar_pl", "asriyy",,
  "asriyy_f", "saani", "saani_pl", "maahir", "maahir_f", "maahir_pl",,
  "hadiyya", "hadiyya_pl", "khaala", "khaala_pl", "aduww", "aduww_pl",,
  "jawhar", "jawhar_pl", "nafiis", "nafiis_f", "sifaara", "shughl",,
  "shughl_pl", "mutab", "mutab_f", "qaaim", "qaaim_f", "maaida",,
  "maaida_pl", "finjaan", "finjaan_pl", "bahr", "bahr_pl", "khalfa",,
  "qaadii", "qaadii_pl", "faadil", "faadil_f", "aadil", "aadil_f",,
  "khubz", "shab", "shab_pl", "iqtisaad", "tijaara", "alhind",,
  "man",
]);
{
  const miss = (id) => !AUDIO.has(id) && !PENDING_AUDIO.has(id);
  const noBase = VOCAB.filter(w => miss(w.id)).map(w => w.id);
  const noFem  = VOCAB.filter(w => w.fem && miss(w.id + "_f")).map(w => w.id + "_f");
  const noPl   = VOCAB.filter(w => w.pl  && miss(w.id + "_pl")).map(w => w.id + "_pl");
  t("모든 단어에 기본형 음성이 있다 (대기 목록 제외)", noBase.length === 0, noBase.slice(0, 15).join(","));
  t("여성형이 있는 단어는 여성형 음성도 있다", noFem.length === 0, noFem.slice(0, 15).join(","));
  t("복수형이 있는 단어는 복수형 음성도 있다", noPl.length === 0, noPl.slice(0, 15).join(","));
  t("녹음 대기 목록이 실제로 빠진 것만 담고 있다",
    [...PENDING_AUDIO].every(id => !AUDIO.has(id)),
    [...PENDING_AUDIO].filter(id => AUDIO.has(id)).join(","));
}

// ── 단어장 목록이 실제로 렌더되는지 (템플릿 문법 오류·런타임 오류를 잡는다)
{
  localStorage.removeItem("known"); localStorage.removeItem("starred"); _known = null;
  wordFilter = { pos: "", starOnly: false, skipKnown: false };
  let err = null;
  try { views.list(undefined); } catch (e) { err = e; }
  t("단어장 목록이 오류 없이 렌더된다", !err, err ? err.message : "");
  const html = $("#main").innerHTML || "";
  t("   체크 버튼이 그려진다", html.includes("toggleStarAt(") && html.includes("toggleKnown("));
  t("   기본 상태는 ☆ / ✓", html.includes("\u2606 안 외워짐") && html.includes("\u2713 외웠음"));

  // 한 단어를 아는 단어로 체크하면 목록 표시가 바뀐다
  const id0 = VOCAB[0].id;
  toggleKnown(id0);
  views.list(undefined);
  t("   체크하면 🏆 로 바뀐다", ($("#main").innerHTML || "").includes("\ud83c\udfc6 아는 단어"));

  // skipKnown 을 켜면 목록에서 빠진다
  wordFilter = { pos: "", starOnly: false, skipKnown: true };
  views.list(undefined);
  const h2 = $("#main").innerHTML || "";
  t("   '아는 단어 제외' 를 켜면 목록에서 사라진다", !h2.includes("toggleKnown('" + id0 + "'"));

  wordFilter = { pos: "", starOnly: false, skipKnown: false };
  localStorage.removeItem("known"); localStorage.removeItem("starred"); _known = null;
}

// ── 제4과 2장 전치사 (2026-11-29)
{
  const L4 = LESSONS.find(l => l.id === "L4");
  t("제4과 절 17개", L4.sections.length === 17, String(L4.sections.length));
  t("제4과 부제가 제4과 전체", /제4과 전체/.test(L4.sub), L4.sub);
  const s9 = L4.sections.find(x => x.id === "L4.9");
  t("2.1 전치사 절이 있다", !!s9);
  t("   접미대명사 표에 عَلَيْهِ", JSON.stringify(s9.table.rows).includes("\u0639\u064e\u0644\u064e\u064a\u0652\u0647\u0650"));
  t("   표가 9인칭", s9.table.cols.length === 9 && s9.table.rows.length === 3);
  t("   مِنَ 는 정관사 앞에서만", s9.rule.includes("مِنْ كُلِّيَّةِ الطِّبِّ"), s9.rule.slice(0, 40));
  t("2.2 لِلّٰهِ 녹는 규칙", EXAMPLES.some(e => e.sec === "L4.10" && e.ar.includes("\u0644\u0650\u0644\u0651\u0670\u0647\u0650")));
  t("2.3 연결형 부사 14개", L4.sections.find(x => x.id === "L4.11").rows.length === 14);
  t("2.4 소유는 전치사로", L4.sections.find(x => x.id === "L4.12").title.includes("가지고 있다"));
  t("유제3 15문장", EXAMPLES.filter(e => e.sec === "L4.14").length === 15,
    String(EXAMPLES.filter(e => e.sec === "L4.14").length));
  // 전치사는 뒤에 소유격 — 유제3 문장이 전부 소유격으로 끝나는지까지는 보지 않지만,
  // 적어도 교재가 مِنَ 로 적은 자리를 مِنْ 으로 바로잡았는지는 고정한다
  t("유제3 13번은 مِنْ (정관사 아님)", EXAMPLES.some(e => e.sec === "L4.14" && e.ar.includes("مِنْ كُلِّيَّةِ الطِّبِّ")));
  const n29 = VOCAB.filter(w => w.date === "2026-11-29");
  t("11/29 신규 32개", n29.length === 32, String(n29.length));
  t("   신규 전부 음성 있음", n29.every(w => AUDIO.has(w.id)), n29.filter(w => !AUDIO.has(w.id)).map(w => w.id).join(","));
  t("   전치사에는 어근 없음", n29.filter(w => w.pos === "전치사").every(w => !w.root));
  t("   지명·전치사 빼고 어근 있음",
    n29.filter(w => !["전치사", "지명"].includes(w.pos) && w.id !== "qasr" && w.id !== "kibriit").every(w => w.root),
    n29.filter(w => !["전치사", "지명"].includes(w.pos) && w.id !== "qasr" && w.id !== "kibriit" && !w.root).map(w => w.id).join(","));
  // 절마다 문장이 실제로 열리는지
  ["L4.9", "L4.10", "L4.11", "L4.12", "L4.13", "L4.14"].forEach(id => {
    let e = null; try { views.lesson(id); } catch (x) { e = x; }
    t("   " + id + " 절이 열린다", !e, e ? e.message : "");
  });
}

// ── 로마자 ع·ء 표기 (2026-11-29 통일)
// 규칙은 tests/translit.js 에 있다. 새 항목을 아포스트로피 없이 넣으면 여기서 걸린다.
{
  const TR = require("./translit.js");
  const MARKED = /[عءأؤإئآ]/;      // ع ء أ ؤ إ ئ آ
  const pairs = [];
  const add = (ar, roman, where) => { if (ar && roman) pairs.push({ ar, roman, where }); };

  VOCAB.forEach(v => {
    add(v.ar, v.roman, `VOCAB ${v.id} roman`);
    add(v.fem, v.femRoman, `VOCAB ${v.id} femRoman`);
    add(v.pl, v.plRoman, `VOCAB ${v.id} plRoman`);
  });
  EXAMPLES.forEach((e, i) => add(e.ar, e.roman, `EXAMPLES[${i}] ${e.sec || ""}`));
  (typeof PHRASES !== "undefined" ? PHRASES : []).forEach((e, i) => add(e.ar, e.roman, `PHRASES[${i}]`));
  (typeof PATTERNS !== "undefined" ? PATTERNS : []).forEach((e, i) => add(e.ar, e.roman, `PATTERNS[${i}]`));
  (typeof HAL_ITEMS !== "undefined" ? HAL_ITEMS : []).forEach((e, i) => add(e.ar, e.roman, `HAL_ITEMS[${i}]`));
  LESSONS.forEach(L => (L.sections || []).forEach(sec => (sec.rows || []).forEach((r, i) =>
    add(r.ar, r.roman, `LESSONS ${sec.id} rows[${i}]`))));

  t("로마자 검사 대상 1100쌍 이상", pairs.length > 1100, String(pairs.length));

  // 1) ع·ء 가 든 항목, 그리고 아포스트로피가 든 항목은 아랍어와 글자 단위로 맞아야 한다.
  //    ع·ء 가 없는 자리의 군더더기 아포스트로피는 짝지을 글자가 없어 여기서 걸린다.
  const checkable = p => MARKED.test(p.ar) || p.roman.includes("'");
  const unaligned = pairs.filter(p => checkable(p) && !TR.align(p.ar, p.roman).ok);
  t("   ع·ء 항목 전부 아랍어와 정렬됨", unaligned.length === 0,
    unaligned.slice(0, 5).map(p => `${p.where}: ${p.roman}`).join(" | "));

  // 2) ع 는 모두 ' 를 달고, ء 는 낱말 머리만 빼고 ' 를 단다.
  const wrong = pairs.map(p => ({ p, want: TR.normalize(p.ar, p.roman) }))
                     .filter(x => x.want !== null && x.want !== x.p.roman);
  t("   ع 는 언제나 ' / ء 는 낱말 머리만 생략", wrong.length === 0,
    wrong.slice(0, 5).map(x => `${x.p.where}: ${x.p.roman} → ${x.want}`).join(" | "));

  // 3) 같은 아랍어 철자가 두 가지 로마자로 갈리지 않는다.
  //    연음 표기(fi l- / 'ala l- / l-bintu / muhammadini)는 문맥 규칙이므로 canon 으로 지운다.
  //    그래서 끝 장모음 길이만 다른 짝(ana / anaa)은 이 검사가 잡지 못한다 — 문맥을 봐야
  //    옳고 그름이 갈리므로 일부러 통과시킨다.
  //    الله 는 관용구에서 격어미를 쓰지 않는 것이 정상이라 뺀다.
  const SET_PHRASE = new Set(["اللهُ", "لِلّٰهِ"]);
  const trim = w => w.replace(/^[\s"'(]+|[\s"')?!.,;:،؟]+$/g, "");
  const byWord = new Map();
  for (const p of pairs) {
    const aw = p.ar.split(/\s+/).filter(Boolean), rw = p.roman.split(/\s+/).filter(Boolean);
    if (aw.length !== rw.length) continue;                 // 파생 설명 행은 낱말 수가 다르다
    for (let i = 0; i < aw.length; i++) {
      const a = trim(aw[i]), r = trim(rw[i]);
      if (!a || !r || SET_PHRASE.has(a)) continue;
      if (!byWord.has(a)) byWord.set(a, new Map());
      byWord.get(a).set(TR.canon(r), r);
    }
  }
  const split = [...byWord].filter(([, g]) => g.size > 1);
  t("   같은 아랍어 → 로마자 한 가지", split.length === 0,
    split.slice(0, 5).map(([a, g]) => `${a}: ${[...g.values()].join(" vs ")}`).join(" | "));
}

// ── 간격 반복 (2026-11-29)
{
  const KEY = "wordstats";
  const d = (n) => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10);

  t("SRS 간격이 1·3·7·21", JSON.stringify(SRS_DAYS) === "[1,3,7,21]", JSON.stringify(SRS_DAYS));
  t("   streak 1 → 1일", srsDays(1) === 1);
  t("   streak 2 → 3일", srsDays(2) === 3);
  t("   streak 3 → 7일", srsDays(3) === 7);
  t("   streak 9 → 21일 (상한)", srsDays(9) === 21, String(srsDays(9)));
  t("   틀려서 streak 0 이어도 1일", srsDays(0) === 1, String(srsDays(0)));

  // 맞힐 때마다 기한이 밀린다
  localStorage.removeItem(KEY); localStorage.removeItem("known"); _known = null;
  const id = VOCAB[0].id;
  bump(id, true);
  t("1회 정답 → 내일", getStats()[id].due === d(1), getStats()[id].due);
  bump(id, true);
  t("2회 정답 → 3일 뒤", getStats()[id].due === d(3), getStats()[id].due);
  bump(id, true);
  t("3회 정답 → 7일 뒤 · 아는 단어", getStats()[id].due === d(7) && statusOf(id) === "known", getStats()[id].due + "/" + statusOf(id));
  t("   기한 전이면 복습 대상 아님", !isDue(id));
  bump(id, true);
  t("4회 정답 → 21일 뒤", getStats()[id].due === d(21), getStats()[id].due);
  bump(id, false);
  t("틀리면 다시 내일 · 학습중", getStats()[id].due === d(1) && statusOf(id) === "learning", getStats()[id].due + "/" + statusOf(id));

  // 기한이 지났으면 복습 대상
  const st = getStats(); st[id].due = d(-1);
  localStorage.setItem(KEY, JSON.stringify(st));
  t("기한 지나면 복습 대상", isDue(id));
  t("기한 기록이 없으면 복습 대상", isDue("__never_studied__"));

  // 손으로 "외웠음" 체크한 것도 21일 뒤 돌아온다 (예전엔 영구 제외)
  localStorage.removeItem(KEY); localStorage.removeItem("known"); _known = null;
  const id2 = VOCAB[1].id;
  toggleKnown(id2);
  t("손 체크 → 아는 단어", statusOf(id2) === "known");
  t("   21일 뒤 기한이 붙는다", getStats()[id2].due === d(21), String(getStats()[id2].due));
  t("   기한 전엔 복습 대상 아님", !isDue(id2));

  // 아는 단어 제외 필터를 켜도 기한이 된 건 빠지지 않는다
  const st2 = getStats(); st2[id2].due = d(-1);
  localStorage.setItem(KEY, JSON.stringify(st2));
  wordFilter.skipKnown = true;
  t("필터 켜도 기한 된 단어는 남는다", applyFilter(VOCAB).some(w => w.id === id2));
  const id3 = VOCAB[2].id;
  toggleKnown(id3);
  t("   기한 안 된 아는 단어는 빠진다", !applyFilter(VOCAB).some(w => w.id === id3));
  wordFilter.skipKnown = false;

  // 뷰가 열린다
  localStorage.removeItem(KEY); localStorage.removeItem("known"); _known = null;
  toggleKnown(VOCAB[3].id);
  const s3 = getStats(); s3[VOCAB[3].id].due = d(-1);
  localStorage.setItem(KEY, JSON.stringify(s3));
  t("복습 기한 1개 집계", dueCount(getStats()) === 1, String(dueCount(getStats())));
  let err = null;
  try { views.home(); views.cards("due"); } catch (e) { err = e; }
  t("홈 · 간격 반복 복습 카드가 열린다", !err, err ? err.message : "");
  t("   덱이 기한 된 단어 1개", deck.length === 1 && deck[0].id === VOCAB[3].id, String(deck.length));
  localStorage.removeItem(KEY); localStorage.removeItem("known"); _known = null;
}

// ── 제4과 3장 2단변화 · 4장 호곁 · 연습 (2026-12-08)
{
  const L4s = LESSONS.find(l => l.id === "L4").sections;
  const sec = (id) => L4s.find(s => s.id === id);
  const s15 = sec("L4.15"), s16 = sec("L4.16"), s17 = sec("L4.17");

  t("3장 2단변화 절이 있다", !!s15 && /2단 변화/.test(s15.title), s15 ? s15.title : "");
  t("   주격 / 목적격·소유격 단 두 칸", s15.table.cols.length === 2, String(s15.table.cols.length));
  t("   교재의 2단변화 단어 4개", s15.table.rows.length === 4, String(s15.table.rows.length));
  t("   목적격·소유격은 파트하로 끝난다",
    s15.table.rows.every(r => /َ$/.test(r.cells[1])),
    s15.table.rows.map(r => r.cells[1]).join(","));
  t("   한정되면 3단변화로 돌아오는 줄이 있다",
    s15.rows.some(r => /اَلْوُزَرَاءِ/.test(r.ar)));
  t("   격 무변화 فَتًى · عَصًا 도 담았다",
    s15.rows.filter(r => /격 무변화/.test(r.note || "")).length === 2);

  t("4장 호격 절이 있다", !!s16 && /호격/.test(s16.title), s16 ? s16.title : "");
  t("   교재의 호격 꼴 10개", s16.rows.length === 10, String(s16.rows.length));
  t("   모든 줄에 يَا 나 أَي / أَيَّت 가 있다",
    s16.rows.every(r => /يَا|أَي/.test(r.ar)),
    s16.rows.filter(r => !/يَا|أَي/.test(r.ar)).map(r => r.ar).join(","));
  t("   연결형·수식어는 목적격이라고 알려준다",
    s16.rows.filter(r => /목적격/.test(r.note || "")).length >= 3);

  t("연습 1·2 절이 있다", !!s17 && /연습 1/.test(s17.title), s17 ? s17.title : "");
  t("   연습 문장 31개 (20 + 11)",
    EXAMPLES.filter(e => e.sec === "L4.17").length === 31,
    String(EXAMPLES.filter(e => e.sec === "L4.17").length));
  t("제4과 모든 절의 단어가 VOCAB 에 있다",
    L4s.every(s => (s.words || []).every(id => VOCAB.some(w => w.id === id))),
    L4s.flatMap(s => (s.words || []).filter(id => !VOCAB.some(w => w.id === id))).join(","));
  t("2단변화 설명이 달린 단어들 (وُزَرَاءُ · جَوَاهِرُ …)",
    ["waziir", "safiir", "jawhar", "maaida", "finjaan"]
      .every(id => /2격변화/.test(VOCAB.find(w => w.id === id).note || "")),
    ["waziir", "safiir", "jawhar", "maaida", "finjaan"]
      .filter(id => !/2격변화/.test(VOCAB.find(w => w.id === id).note || "")).join(","));

  let err = null;
  try { views.lesson("L4.15"); views.lesson("L4.16"); views.lesson("L4.17"); } catch (e) { err = e; }
  t("새 절 세 개가 모듈 열린다", !err, err ? err.message : "");
}

console.log("PASS:"); ok.forEach(x => console.log("  \u2713 " + x));
if (bad.length) { console.log("\nFAIL:"); bad.forEach(x => console.log("  \u2717 " + x)); process.exit(1); }
console.log(`\n${ok.length}/${ok.length} \ud1b5\uacfc`);
