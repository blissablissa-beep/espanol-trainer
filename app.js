"use strict";
const PEOPLE = ["yo", "tú", "él / ella / usted", "nosotros / nosotras", "vosotros / vosotras", "ellos / ellas / ustedes"];
const LEVELS = ["A1", "A2", "B1", "B2", "C1", "C2"];
const POS_FILTERS = ["all", "verb", "noun", "adjective", "adverb", "other"];
const GRADE_FILTERS = ["all", "unrated", "again", "hard", "good", "known"];
const INDEX_PAGE_SIZE = 120;
const GRADE_ORDER = { again: 0, hard: 1, good: 2, known: 3 };
const DATA_FILES = ["./data/words.json", "./data/words2.json", "./data/words3.json", "./data/words4.json", "./data/words5.json", "./data/words6.json", "./data/words7.json", "./data/words8.json", "./data/words9.json", "./data/words10.json", "./data/words11.json", "./data/words12.json", "./data/words13.json", "./data/words14.json", "./data/words15.json", "./data/words16.json"];

const I18N = {
  ja: {
    speakLabel: "「%s」をスペイン語で読み上げる",
    speechPreparing: "読み上げ準備中…",
    speechUnsupported: "このブラウザは音声読み上げに対応していません。",
    speechVoiceUnavailable: "スペイン語の音声を利用できません。",
    speechFailed: "読み上げを開始または完了できませんでした。",
    intro: "意味だけでなく、語感・語源・結びつき・活用まで。使えるスペイン語を静かに積み上げます。",
    search: "単語・意味・例文を検索",
    meaning: "意味", nuance: "語感・ニュアンス", etymology: "語源",
    minimal: "Minimal pair", synonyms: "類義語", equiv: "他言語の相当語",
    collocations: "コロケーション", examples: "例文", conjugation: "活用",
    rate: "このカードの理解度", known: "定着", again: "もう一度", hard: "難しい", good: "理解",
    today: "Today", dictionary: "Dictionary", review: "Review", bookmarks: "ブックマーク", quiz: "Quiz", words: "語", showMore: "さらに表示",
    back: "単語一覧へ戻る", allLevels: "全レベル", allTypes: "全品詞",
    allGrades: "すべて", unrated: "未評価", sortAlpha: "ABC順", sortGrade: "理解度順",
    noReview: "今日の復習はありません", noReviewSub: "理解度を付けた単語が、期限の日にここへ並びます。",
    typeLabels: { verb: "動詞", noun: "名詞", adjective: "形容詞", adverb: "副詞・副詞句", other: "その他" }
  },
  es: {
    speakLabel: "Escuchar la pronunciación de «%s»",
    speechPreparing: "Preparando la pronunciación…",
    speechUnsupported: "Este navegador no admite la síntesis de voz.",
    speechVoiceUnavailable: "No hay una voz en español disponible.",
    speechFailed: "No se pudo iniciar o completar la pronunciación.",
    intro: "No solo significados: matices, etimología, colocaciones y conjugaciones para construir un vocabulario vivo.",
    search: "Buscar palabra, significado o ejemplo",
    meaning: "Significado", nuance: "Matices de uso", etymology: "Etimología",
    minimal: "Contraste mínimo", synonyms: "Sinónimos", equiv: "Equivalentes",
    collocations: "Colocaciones", examples: "Ejemplos", conjugation: "Conjugación",
    rate: "¿Cuánto conoces esta palabra?", known: "Aprendida", again: "Repetir", hard: "Difícil", good: "Entendida",
    today: "Hoy", dictionary: "Diccionario", review: "Repaso", bookmarks: "Favoritos", quiz: "Quiz", words: "palabras", showMore: "Mostrar más",
    back: "Volver a la lista", allLevels: "Todos los niveles", allTypes: "Todas las categorías",
    allGrades: "Todas", unrated: "Sin valorar", sortAlpha: "Orden alfabético", sortGrade: "Por nivel de dominio",
    noReview: "No hay repasos para hoy", noReviewSub: "Las palabras valoradas aparecerán aquí cuando llegue su fecha.",
    typeLabels: { verb: "Verbos", noun: "Sustantivos", adjective: "Adjetivos", adverb: "Adverbios y locuciones", other: "Otros" }
  }
};

const state = {
  words: [], mode: "today",
  lang: localStorage.getItem("esn_lang") || "ja",
  query: "", level: "all", pos: "all", grade: "all", sort: "alpha", indexLimit: INDEX_PAGE_SIZE,
  todayOverride: null, currentWordId: null,
  bookmarks: new Set(JSON.parse(localStorage.getItem("esn_bookmarks") || "[]")),
  progress: JSON.parse(localStorage.getItem("esn_progress") || "{}")
};
if (!I18N[state.lang]) state.lang = "ja";

const $ = (s) => document.querySelector(s);
const esc = (v) => String(v ?? "").replace(/[&<>'"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "'": "&#39;", '"': "&quot;" })[c]);

function save() {
  localStorage.setItem("esn_bookmarks", JSON.stringify([...state.bookmarks]));
  localStorage.setItem("esn_progress", JSON.stringify(state.progress));
  localStorage.setItem("esn_lang", state.lang);
}

function validateWords(words) {
  if (!Array.isArray(words)) throw new Error("words.json must be an array");
  const ids = new Set();
  for (const w of words) {
    for (const f of ["id","sid","word","ipa","level","grammar","usage","meaning","nuance","etymology","minimal","synonyms","equivalents","collocations","examples"]) {
      if (w[f] === undefined) throw new Error(`${w.id || "unknown"}: missing ${f}`);
    }
    if (ids.has(w.id)) throw new Error(`duplicate id: ${w.id}`);
    ids.add(w.id);
    if (w.grammar.pos === "verb" && (!w.grammar.auxiliary || !w.grammar.pastParticiple || !w.grammar.gerundPresent || !w.conjugations)) {
      throw new Error(`${w.id}: incomplete verb data`);
    }
  }
  return words;
}

function normalizePos(w) {
  const p = String(w.grammar?.pos || "").toLowerCase();
  if (["verb","noun","adjective","adverb"].includes(p)) return p;
  if (p === "adj") return "adjective";
  if (p.includes("adverb")) return "adverb";
  return "other";
}

function seededShuffle(items, seed) {
  const r = [...items]; let v = seed || 1;
  const rnd = () => { v = (v * 1664525 + 1013904223) >>> 0; return v / 4294967296; };
  for (let i = r.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [r[i], r[j]] = [r[j], r[i]]; }
  return r;
}
const dayNumber = () => { const n = new Date(); return Math.floor(new Date(n.getFullYear(), n.getMonth(), n.getDate()).getTime() / 86400000); };

function todayWords() {
  if (state.todayOverride) return state.todayOverride.map((id) => state.words.find((w) => w.id === id)).filter(Boolean);
  return seededShuffle(state.words, dayNumber()).slice(0, 5);
}

function searchable(w) {
  return [w.word, w.id, ...(w.meaning?.ja || []), ...(w.meaning?.es || []), ...(w.synonyms || []),
    ...(w.collocations || []).flatMap((c) => typeof c === "string" ? [c] : [c.es, c.ja].filter(Boolean)),
    ...(w.examples || []).flatMap((e) => [e.es, e.ja])].join(" ").toLocaleLowerCase();
}

const gradeOf = (w) => state.progress[w.id]?.grade || null;

function reviewWords(now = Date.now()) {
  return state.words
    .filter((w) => {
      const p = state.progress[w.id];
      return p && typeof p.due === "number" && p.due <= now;
    })
    .sort((a, b) => state.progress[a.id].due - state.progress[b.id].due);
}

function indexWords() {
  let ws = state.mode === "bookmarks" ? state.words.filter((w) => state.bookmarks.has(w.id)) : [...state.words];
  if (state.level !== "all") ws = ws.filter((w) => w.level === state.level);
  if (state.pos !== "all") ws = ws.filter((w) => normalizePos(w) === state.pos);
  if (state.grade === "unrated") ws = ws.filter((w) => !gradeOf(w));
  else if (state.grade !== "all") ws = ws.filter((w) => gradeOf(w) === state.grade);
  const q = state.query.toLocaleLowerCase();
  if (q) ws = ws.filter((w) => searchable(w).includes(q));
  return ws.sort((a, b) => {
    if (q) {
      const rank = (w) => w.word.toLocaleLowerCase() === q ? 0 : w.word.toLocaleLowerCase().startsWith(q) ? 1 : 2;
      if (rank(a) !== rank(b)) return rank(a) - rank(b);
    }
    if (state.sort === "grade") {
      const ga = GRADE_ORDER[gradeOf(a)] ?? 4;
      const gb = GRADE_ORDER[gradeOf(b)] ?? 4;
      if (ga !== gb) return ga - gb;
    }
    return a.word.localeCompare(b.word, "es", { sensitivity: "base" });
  });
}

const section = (label, body) => `<section class="section"><h3 class="label">${label}</h3>${body}</section>`;

function chipList(items = []) {
  return `<div class="chip-list">${items.map((item) => {
    let v = "";
    if (typeof item === "string") v = item;
    else if (item && typeof item === "object") v = state.lang === "ja" ? [item.es, item.ja].filter(Boolean).join(" — ") : (item.es || item.ja || "");
    return v ? `<span class="chip">${esc(v)}</span>` : "";
  }).join("")}</div>`;
}

function conjugationsHtml(w, text) {
  if (!w.conjugations) return "";
  const moods = Object.entries(w.conjugations).map(([mood, tenses]) => {
    const blocks = Object.entries(tenses).map(([tense, forms]) => {
      const rows = forms.map((form, i) => `<tr><th>${esc(PEOPLE[i] || "")}</th><td>${esc(form)}</td></tr>`).join("");
      return `<details class="tense"><summary>${esc(tense)}</summary><table class="conj-table"><tbody>${rows}</tbody></table></details>`;
    }).join("");
    return `<details class="mood"><summary>${esc(mood)}</summary>${blocks}</details>`;
  }).join("");
  return `<details class="conjugation"><summary>${text.conjugation}</summary>${moods}</details>`;
}

function cardHtml(w) {
  const text = I18N[state.lang];
  const meanings = w.meaning[state.lang] || w.meaning.ja;
  const nuance = w.nuance[state.lang] || w.nuance.ja;
  const etymology = w.etymology[state.lang] || w.etymology.ja;
  const usage = [...(w.usage?.register || []), ...(w.usage?.medium || []), ...(w.usage?.situations || [])];
  const minimal = `<div class="minimal">${w.minimal.map((m) => `<b>${esc(m.word)}</b><span>${esc(m[state.lang] || m.ja)}</span>`).join("")}</div>`;
  const equiv = Object.entries(w.equivalents || {}).map(([lang, list]) =>
    `<span class="chip"><b>${lang.toUpperCase()}</b> · ${esc(list.join(", "))}</span>`).join("");
  const examples = w.examples.map((e) => `<div class="example-block"><p class="example">${esc(e.es)}</p>${state.lang === "ja" ? `<p class="translation">${esc(e.ja)}</p>` : ""}</div>`).join("");
  const verbSection = w.grammar.pos === "verb" ? `<div class="section"><div class="verb-summary">
      <span>auxiliar <b>${esc(w.grammar.auxiliary)}</b></span>
      <span>participio <b>${esc(w.grammar.pastParticiple)}</b></span>
      <span>gerundio <b>${esc(w.grammar.gerundPresent)}</b></span></div>
      ${conjugationsHtml(w, text)}</div>` : "";
  const label = text.speakLabel.replace("%s", w.word);
  return `<article class="card" id="card-${esc(w.id)}">
    <header class="card-head"><div>
      <div class="word-row"><h2 class="word">${esc(w.word)}</h2>
        <span class="word-audio"><button class="speak-button" data-speak="${esc(w.word)}" aria-label="${esc(label)}" title="${esc(label)}" type="button"><span aria-hidden="true">🔊</span></button><span class="speech-status" role="status" aria-live="polite"></span></span>
        <span class="ipa">${esc(w.ipa)}</span></div>
      <div class="grammar">${esc(w.grammar.label[state.lang] || w.grammar.label.ja)}${w.grammar.gender ? ` · ${w.grammar.gender === "masculine" ? "m." : "f."} (${w.grammar.article || (w.grammar.gender === "masculine" ? "el" : "la")})` : ""}${w.grammar.plural ? ` · pl. ${esc(w.grammar.plural)}` : ""}${w.grammar.pattern ? ` · ${esc(w.grammar.pattern)}` : ""}</div>
      <div class="badges"><span class="badge level">${esc(w.level)}</span><span class="badge">${esc(String(w.frequency || "").replaceAll("_", " "))}</span>${usage.map((u) => `<span class="badge usage">${esc(u)}</span>`).join("")}</div>
    </div>
    <button class="bookmark ${state.bookmarks.has(w.id) ? "on" : ""}" data-bookmark="${esc(w.id)}" aria-label="ブックマーク" type="button">★</button></header>
    <div class="card-body">
      ${section(text.meaning, `<p class="meaning">${esc(meanings.join("；"))}</p><p class="es-note">${esc((w.meaning.es || []).join(" "))}</p>`)}
      ${section(text.nuance, `<p>${esc(nuance)}</p>`)}
      <div class="twocol">${section(text.etymology, `<p>${esc(etymology)}</p>`)}${section(text.minimal, minimal)}</div>
      <div class="twocol">${section(text.synonyms, chipList(w.synonyms))}${section(text.equiv, `<div class="chip-list">${equiv}</div>`)}</div>
      ${section(text.collocations, chipList(w.collocations))}
      ${section(text.examples, examples)}
      ${verbSection}
      <div class="grade-box"><span>${text.rate}</span><div class="grades">${["again","hard","good","known"].map((g) => `<button class="grade ${gradeOf(w) === g ? "active" : ""}" data-grade="${g}" data-id="${esc(w.id)}" type="button">${text[g]}</button>`).join("")}</div></div>
    </div></article>`;
}

function indexHtml(ws) {
  const text = I18N[state.lang];
  if (!ws.length) return $("#emptyTemplate").innerHTML;
  const shown = ws.slice(0, state.indexLimit);
  const more = ws.length > shown.length
    ? `<div class="show-more-row"><button class="show-more" data-show-more type="button">${esc(text.showMore)} (${shown.length} / ${ws.length})</button></div>` : "";
  return `<div class="word-index" role="list">${shown.map((w) => `
    <a class="word-link" href="#word=${encodeURIComponent(w.id)}" role="listitem">
      <span class="index-word">${esc(w.word)}</span>
      <span class="index-meta">${gradeOf(w) ? `<span class="grade-badge grade-${gradeOf(w)}">${esc(text[gradeOf(w)])}</span>` : ""}<span class="mini-badge">${esc(w.level)}</span></span></a>`).join("")}</div>${more}`;
}

function renderFilters() {
  const text = I18N[state.lang];
  $("#levelFilters").innerHTML = ["all", ...LEVELS].map((l) =>
    `<button class="filter-chip ${state.level === l ? "active" : ""}" data-level="${l}" type="button">${l === "all" ? text.allLevels : l}</button>`).join("");
  $("#posFilters").innerHTML = POS_FILTERS.map((p) =>
    `<button class="filter-chip ${state.pos === p ? "active" : ""}" data-pos="${p}" type="button">${p === "all" ? text.allTypes : text.typeLabels[p]}</button>`).join("");
  $("#gradeFilters").innerHTML = GRADE_FILTERS.map((g) =>
    `<button class="filter-chip ${state.grade === g ? "active" : ""}" data-grade-filter="${g}" type="button">${g === "all" ? text.allGrades : text[g]}</button>`).join("");
  $("#sortFilters").innerHTML = [["alpha", text.sortAlpha], ["grade", text.sortGrade]].map(([s, label]) =>
    `<button class="filter-chip ${state.sort === s ? "active" : ""}" data-sort="${s}" type="button">${label}</button>`).join("");
}

const routedId = () => location.hash.startsWith("#word=") ? decodeURIComponent(location.hash.slice(6)) : null;
function clearRoute() {
  state.currentWordId = null;
  if (location.hash.startsWith("#word=")) history.replaceState(null, "", location.pathname + location.search);
}

function render() {
  stopSpeech();
  const text = I18N[state.lang];
  const rid = routedId();
  if (rid) state.currentWordId = rid;
  $("#introText").textContent = text.intro;
  $("#searchInput").placeholder = text.search;
  $("#langBtn").textContent = state.lang.toUpperCase();
  $("#todayLabel").textContent = text.today;
  $("#dictionaryLabel").textContent = text.dictionary;
  $("#reviewLabel").textContent = text.review;
  $("#bookmarkLabel").textContent = text.bookmarks;
  $("#quizLabel").textContent = text.quiz;
  $("#quizCount").textContent = Math.min(10, state.words.length);
  $("#todayCount").textContent = Math.min(5, state.words.length);
  $("#dictionaryCount").textContent = state.words.length;
  $("#reviewCount").textContent = reviewWords().length;
  $("#bookmarkCount").textContent = state.bookmarks.size;
  document.querySelectorAll(".tab").forEach((b) => b.classList.toggle("active", b.dataset.mode === state.mode));

  const detail = state.currentWordId ? state.words.find((w) => w.id === state.currentWordId) : null;
  if (detail) {
    $("#filterPanel").hidden = true; $("#shuffleBtn").hidden = true; $("#status").textContent = "";
    $("#cards").innerHTML = `<button class="back-link" id="backToIndex" type="button">← ${text.back}</button>${cardHtml(detail)}`;
    return;
  }
  if (state.mode === "quiz" && !state.query) {
    $("#filterPanel").hidden = true; $("#shuffleBtn").hidden = true; $("#status").textContent = "";
    if (window.renderQuiz) window.renderQuiz();
    return;
  }
  const showIndex = state.mode !== "today" || Boolean(state.query);
  $("#filterPanel").hidden = !showIndex || state.mode === "review";
  $("#shuffleBtn").hidden = state.mode !== "today" || Boolean(state.query);
  if (state.mode === "review") {
    const q = state.query.toLocaleLowerCase();
    const ws = reviewWords().filter((w) => !q || searchable(w).includes(q));
    $("#status").textContent = `${ws.length} ${text.words}`;
    $("#cards").innerHTML = ws.length ? indexHtml(ws)
      : `<div class="empty"><div>◇</div><h2>${text.noReview}</h2><p>${text.noReviewSub}</p></div>`;
  } else if (showIndex) {
    renderFilters();
    const ws = indexWords();
    $("#status").textContent = `${ws.length} ${text.words}`;
    $("#cards").innerHTML = indexHtml(ws);
  } else {
    const ws = todayWords();
    $("#status").textContent = `${ws.length} ${text.words}`;
    $("#cards").innerHTML = ws.length ? ws.map(cardHtml).join("") : $("#emptyTemplate").innerHTML;
  }
}

let activeSpeech = null;
function stopSpeech() {
  if (!activeSpeech) return;
  activeSpeech.finish();
  window.speechSynthesis?.cancel();
}
function speakSpanish(spoken, status) {
  const synth = window.speechSynthesis;
  const Utterance = window.SpeechSynthesisUtterance;
  const text = I18N[state.lang];
  if (!synth || typeof Utterance !== "function") { if (status) status.textContent = text.speechUnsupported; return; }
  stopSpeech();
  const utterance = new Utterance(spoken);
  const voices = synth.getVoices();
  const voice = voices.find((v) => v.lang.toLowerCase() === "es-es") || voices.find((v) => /^es(?:-|$)/i.test(v.lang));
  utterance.lang = voice?.lang || "es-ES";
  utterance.rate = 0.9;
  if (voice) utterance.voice = voice;
  const request = {
    utterance,
    finish(message = "") {
      if (activeSpeech !== request) return;
      clearTimeout(startTimer);
      if (status) status.textContent = message;
      activeSpeech = null;
    }
  };
  const startTimer = setTimeout(() => { request.finish(text.speechFailed); synth.cancel(); }, 5000);
  activeSpeech = request;
  if (status) status.textContent = text.speechPreparing;
  utterance.onstart = () => { if (activeSpeech === request) { clearTimeout(startTimer); if (status) status.textContent = ""; } };
  utterance.onend = () => request.finish();
  utterance.onerror = ({ error }) => request.finish(
    error === "language-unavailable" || error === "voice-unavailable" ? text.speechVoiceUnavailable : text.speechFailed);
  try { synth.speak(utterance); } catch { request.finish(text.speechFailed); }
}

document.addEventListener("click", (event) => {
  const speakBtn = event.target.closest("[data-speak]");
  if (speakBtn) { speakSpanish(speakBtn.dataset.speak, speakBtn.closest(".word-audio")?.querySelector(".speech-status")); return; }
  const bm = event.target.closest("[data-bookmark]");
  if (bm) { const id = bm.dataset.bookmark; state.bookmarks.has(id) ? state.bookmarks.delete(id) : state.bookmarks.add(id); save(); render(); return; }
  const grade = event.target.closest("[data-grade]");
  if (grade) {
    const days = { again: 0, hard: 1, good: 4, known: 14 }[grade.dataset.grade];
    state.progress[grade.dataset.id] = { grade: grade.dataset.grade, due: Date.now() + days * 86400000 };
    save(); render(); return;
  }
  const tab = event.target.closest(".tab");
  if (tab) { clearRoute(); state.mode = tab.dataset.mode; state.query = ""; $("#searchInput").value = ""; state.indexLimit = INDEX_PAGE_SIZE; render(); return; }
  const lvl = event.target.closest("[data-level]");
  if (lvl) { state.level = lvl.dataset.level; state.indexLimit = INDEX_PAGE_SIZE; render(); return; }
  const pos = event.target.closest("[data-pos]");
  if (pos) { state.pos = pos.dataset.pos; state.indexLimit = INDEX_PAGE_SIZE; render(); return; }
  const gradeFilter = event.target.closest("[data-grade-filter]");
  if (gradeFilter) { state.grade = gradeFilter.dataset.gradeFilter; state.indexLimit = INDEX_PAGE_SIZE; render(); return; }
  const sort = event.target.closest("[data-sort]");
  if (sort) { state.sort = sort.dataset.sort; state.indexLimit = INDEX_PAGE_SIZE; render(); return; }
  if (event.target.closest("[data-show-more]")) { state.indexLimit += INDEX_PAGE_SIZE; render(); return; }
  if (event.target.closest("#backToIndex")) { clearRoute(); render(); }
});

$("#langBtn").addEventListener("click", () => { state.lang = state.lang === "ja" ? "es" : "ja"; save(); render(); });
$("#themeBtn").addEventListener("click", () => document.documentElement.classList.toggle("dark"));
$("#shuffleBtn").addEventListener("click", () => {
  state.todayOverride = seededShuffle(state.words, Date.now() >>> 0).slice(0, 5).map((w) => w.id);
  render();
});
$("#searchInput").addEventListener("input", (e) => { clearRoute(); state.query = e.target.value.trim(); state.indexLimit = INDEX_PAGE_SIZE; render(); });
window.addEventListener("hashchange", () => { state.currentWordId = routedId(); render(); });

Promise.all(DATA_FILES.map((path) =>
  fetch(`${path}?v=1`, { cache: "no-store" }).then((res) => {
    if (!res.ok) throw new Error(`データを読み込めません: ${path}`);
    return res.json();
  }).catch((err) => {
    if (DATA_FILES.length > 1) return [];
    throw err;
  })
))
  .then((groups) => groups.flat())
  .then(validateWords)
  .then((words) => { state.words = words; render(); })
  .catch((error) => { console.error(error); $("#status").textContent = `データ読み込みエラー: ${error.message}`; });

if ("serviceWorker" in navigator && location.protocol !== "file:") {
  navigator.serviceWorker.register("./sw.js");
}
