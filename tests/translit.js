// 로마자 표기 규칙을 한 곳에 적어 둔 모듈. 2026-11-29 에 ع·ء 표기를 통일하면서 만들었다.
//
//   ع          → 언제나 아포스트로피 '        (sarii'atun, 'arabiyyun, ma'a)
//   ء أ إ ؤ ئ آ → 아포스트로피, 단 로마자 낱말 맨 앞은 쓰지 않는다
//                 (ra'sun, fuqaraa'u, haa'ulaa'i / 그러나 ana, ummun, abnaa'un)
//                 아랍어는 모음으로 시작하는 낱말 앞에 성문 파열이 저절로 오므로
//                 낱말 머리에 적으면 정보가 없는 기호만 늘어난다.
//
// 위치는 아랍어 철자를 로마자와 한 글자씩 맞춰서 찾는다. 로마자 문자열만 보고
// 고치면 ع 과 ء 와 아무것도 없는 자리를 구별할 수 없다.

const AYN = "ع";
const HAMZA = new Set(["ء", "أ", "ؤ", "إ", "ئ"]);
const MADDA = "آ"; // آ = 함자 + aa

const CONS = {
  "ب": ["b"], "ت": ["t"], "ث": ["th"], "ج": ["j"], "ح": ["h"],
  "خ": ["kh"], "د": ["d"], "ذ": ["dh"], "ر": ["r"], "ز": ["z"],
  "س": ["s"], "ش": ["sh"], "ص": ["s"], "ض": ["d"], "ط": ["t"],
  "ظ": ["z"], "غ": ["gh"], "ف": ["f"], "ق": ["q"], "ك": ["k"],
  "ل": ["l", ""],                 // "" = 태양문자 동화 (ash-shamsu)
  "م": ["m"], "ن": ["n"], "ه": ["h", ""],
  "و": ["w", "uu", "u", ""], "ي": ["y", "ii", "i", ""],
  "ة": ["t", "h", ""],
  "ا": ["aa", "a", "i", "u", ""], "ى": ["aa", "a", ""], "ٰ": ["aa", "a", ""],
};
const DIAC = {
  "َ": ["a", ""], "ِ": ["i", ""], "ُ": ["u", ""], "ْ": [""],
  "ً": ["ani", "an", "a", ""],     // 탄윈 + 와슬 → -an / -ani
  "ٍ": ["ini", "in", "i", ""],
  "ٌ": ["unu", "un", "u", ""],
};
const SHADDA = "ّ";
const SKIP_AR = new Set(["ـ", "ٓ", "ٔ", "ٕ", "‌", "‍"]);
// 한쪽 필드에만 있는 기호들 (교재 표기·화살표·복수 표시 등)
const GLUE = {
  " ": [" ", "-", ""], "،": [",", ""], "؟": ["?", ""], "؛": [";", ""],
  ".": [".", ""], ",": [",", ""], "?": ["?", ""], "!": ["!", ""], ":": [":", ""],
  "→": ["→", "", " "], "/": ["/", "", " "], "(": ["(", ""], ")": [")", ""],
  "…": ["…", ""], "\"": ["\"", ""], "—": ["—", "", " "],
  "·": ["·", "", " "], "+": ["+", "", " "], "=": ["=", "", " "],
};
const SEP = /[\s\-ǀ|·+=]/;
const TRAILING_OK = /^[\s\-ǀ|·,.?!;:→…]*$/;
const isDiac = (c) => DIAC[c] !== undefined || c === SHADDA || SKIP_AR.has(c);

// 아랍어는 샷다를 모음기호 뒤에 적지만 소리는 겹자음이 먼저다. 순서를 맞춘다.
function reorderShadda(chars) {
  const out = chars.slice();
  for (let i = 0; i < out.length; i++) {
    if (!(CONS[out[i]] || out[i] === AYN || HAMZA.has(out[i]) || out[i] === MADDA)) continue;
    let j = i + 1, sh = -1;
    while (j < out.length && isDiac(out[j])) { if (out[j] === SHADDA) { sh = j; break; } j++; }
    if (sh > i + 1) { out.splice(sh, 1); out.splice(i + 1, 0, SHADDA); }
  }
  return out;
}

// 아랍어 쪽만 손본다. 로마자는 그대로 둬야 인덱스가 저장된 문자열과 1:1 로 맞는다.
function prep(ar, rom) {
  let a = String(ar).trim();
  a = a.replace(/الله/g, "اللاه"); // الله 는 알리프를 빼고 적는다
  a = a.replace(/(^|\s)ج(\s|$)/g, " ");                                     // ج = "복수"
  if (a.includes("→") && !String(rom).includes("→")) a = a.split("→").pop();
  return [a.replace(/\s+/g, " ").trim(), String(rom)];
}

// 성공하면 { ok:true, marks:[{ romIdx, has, ch }] } — ع·ء 각각이 로마자 어느 자리인지
function align(ar, rom) {
  const [pa, pr] = prep(ar, rom);
  const A = reorderShadda([...pa]);
  const R = pr.toLowerCase();
  const best = { ok: false, marks: null };
  const dead = new Set();

  function go(ai, ri, marks) {
    if (best.ok) return;
    const key = ai + ":" + ri;
    if (dead.has(key)) return;

    if (ai >= A.length) {
      if (TRAILING_OK.test(R.slice(ri))) { best.ok = true; best.marks = marks.slice(); return; }
      dead.add(key); return;
    }
    const c = A[ai];

    if (SKIP_AR.has(c)) { go(ai + 1, ri, marks); if (!best.ok) dead.add(key); return; }
    if (ri < R.length && SEP.test(R[ri])) { go(ai, ri + 1, marks); if (best.ok) return; }

    if (GLUE[c]) {
      for (const f of GLUE[c]) {
        if (f === "" || R.startsWith(f, ri)) { go(ai + 1, ri + f.length, marks); if (best.ok) return; }
      }
      dead.add(key); return;
    }

    if (c === SHADDA) {
      let j = ai - 1;
      while (j >= 0 && isDiac(A[j])) j--;
      for (const f of (CONS[A[j]] || []).filter((x) => x && !/^[aiu]/.test(x))) {
        if (R.startsWith(f, ri)) { go(ai + 1, ri + f.length, marks); if (best.ok) return; }
      }
      go(ai + 1, ri, marks);
      if (!best.ok) dead.add(key);
      return;
    }

    if (c === AYN || HAMZA.has(c) || c === MADDA) {
      const tails = c === MADDA ? ["aa", "a"] : [""];
      for (const t of tails) {
        if (R.startsWith("'" + t, ri)) {
          go(ai + 1, ri + 1 + t.length, marks.concat([{ romIdx: ri, has: true, ch: c }]));
          if (best.ok) return;
        }
      }
      for (const t of tails) {
        if (R.startsWith(t, ri)) {
          go(ai + 1, ri + t.length, marks.concat([{ romIdx: ri, has: false, ch: c }]));
          if (best.ok) return;
        }
      }
      dead.add(key); return;
    }

    const forms = CONS[c] || DIAC[c];
    if (!forms) { dead.add(key); return; }
    for (const f of forms) {
      if (f === "" || R.startsWith(f, ri)) { go(ai + 1, ri + f.length, marks); if (best.ok) return; }
    }
    dead.add(key); return;
  }
  go(0, 0, []);
  return best;
}

// 규칙대로 고친 로마자. 정렬이 안 되면 null.
function normalize(ar, rom) {
  const res = align(ar, rom);
  if (!res.ok) return null;
  const edits = [];
  for (const mk of res.marks) {
    const atWordStart = mk.romIdx === 0 || /\s/.test(rom[mk.romIdx - 1] || "");
    const want = mk.ch === AYN ? true : !atWordStart;
    if (want !== mk.has) edits.push({ at: mk.romIdx, add: want });
  }
  let out = rom;
  for (const e of edits.sort((a, b) => b.at - a.at)) {
    out = e.add ? out.slice(0, e.at) + "'" + out.slice(e.at)
                : out.slice(0, e.at) + out.slice(e.at + 1);
  }
  return out;
}

// 연음 표기를 지운 비교용 꼴. 같은 낱말이 문맥에 따라 이렇게 갈리는 것은 규칙이다:
//   관사·와슬 앞에서 끝 장모음이 짧아진다      fii → fi l-fasli, 'alaa → 'ala l-kursiyyi
//   앞에 낱말이 있으면 اَل 의 a 가 떨어진다     al-bintu → l-bintu
//   탄윈 뒤에 와슬이 오면 이음모음이 붙는다     muhammadin → muhammadini
function canon(r) {
  return String(r).toLowerCase().replace(/-/g, "")
    .replace(/^al(?=[a-z])/, "l")
    .replace(/(aa|ii|uu)$/, (m) => m[0])
    .replace(/(an|in|un)i$/, "$1");
}

module.exports = { align, normalize, canon, prep, AYN, HAMZA, MADDA };
