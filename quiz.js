"use strict";
/* Español Trainer — Quiz tab.
   Pure question-generation logic first (also loadable headlessly for tests),
   then the DOM UI, which reuses app.js globals (state, I18N, esc, $, save,
   gradeOf, normalizePos, LEVELS) from the shared classic-script scope. */
(() => {
  const LEVELS_Q = ["A1", "A2", "B1", "B2", "C1", "C2"];

  function shuffle(items, rng = Math.random) {
    const r = [...items];
    for (let i = r.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [r[i], r[j]] = [r[j], r[i]];
    }
    return r;
  }

  const norm = (s) => String(s ?? "").trim().toLocaleLowerCase();

  function senses(card, lang) {
    const list = card.meaning?.[lang] || card.meaning?.ja || [];
    return Array.isArray(list) ? list : [list];
  }

  const ES_STOP = new Set(["para", "como", "cuando", "donde", "porque", "también",
    "sobre", "entre", "desde", "hasta", "tiene", "hacer", "persona", "personas",
    "cosa", "cosas", "algo", "alguien", "manera", "forma", "parte", "lugar"]);
  const JA_STOP = new Set(["する", "した", "して", "される", "こと", "もの", "よう",
    "ため", "から", "まで", "ある", "いる", "なる", "れる", "られる", "させる",
    "ことの", "という", "にお", "では", "には", "とは", "として"]);

  /* Content tokens of a meaning gloss: latin words (len>=4, no stopwords)
     plus CJK character bigrams, so overlap works for both ja and es glosses. */
  function glossTokens(card, lang) {
    const text = senses(card, lang).join(" ");
    const tokens = new Set();
    for (const w of text.toLocaleLowerCase().match(/[a-záéíóúüñ]+/g) || []) {
      if (w.length >= 4 && !ES_STOP.has(w)) tokens.add(w);
    }
    for (const run of text.match(/[ぁ-んァ-ヶ一-龠々]+/g) || []) {
      for (let i = 0; i + 1 < run.length; i++) {
        const bi = run.slice(i, i + 2);
        if (!JA_STOP.has(bi)) tokens.add(bi);
      }
      if (run.length === 1) tokens.add(run);
    }
    return tokens;
  }

  function overlapCount(a, b) {
    let n = 0;
    for (const t of a) if (b.has(t)) n++;
    return n;
  }

  const synonymSet = (card) => new Set((card.synonyms || []).map(norm));

  function regularPlural(word) {
    const w = norm(word);
    if (/[aeiouáéíóú]$/.test(w)) return w + "s";
    if (w.endsWith("z")) return w.slice(0, -1) + "ces";
    if (/[áéíóú][ns]$/.test(w)) return w.replace(/([áéíóú])([ns])$/,
      (m, v, c) => ({ á: "a", é: "e", í: "i", ó: "o", ú: "u" }[v]) + c + "es");
    if (/[s]$/.test(w)) return w;
    return w + "es";
  }

  /* Every surface form that may legitimately be blanked in an example:
     headword, plural, gender/number variants, participle, gerund and all
     conjugated forms from the card's conjugation table. */
  function formsOf(card) {
    const forms = new Map();
    const add = (form, info) => {
      const key = norm(form);
      if (key && !forms.has(key)) forms.set(key, { form: key, ...info });
    };
    const w = norm(card.word);
    add(w, { kind: "base" });
    if (card.grammar?.plural) add(card.grammar.plural, { kind: "plural" });
    add(regularPlural(w), { kind: "plural" });
    if (w.endsWith("o")) {
      add(w.slice(0, -1) + "a", { kind: "fem" });
      add(w + "s", { kind: "plural" });
      add(w.slice(0, -1) + "as", { kind: "fem-plural" });
    } else if (w.endsWith("a")) {
      add(w + "s", { kind: "plural" });
    } else if (w.endsWith("e")) {
      add(w + "s", { kind: "plural" });
    }
    if (card.grammar?.pastParticiple) add(card.grammar.pastParticiple, { kind: "participle" });
    if (card.grammar?.gerundPresent) add(card.grammar.gerundPresent, { kind: "gerund" });
    for (const [mood, tenses] of Object.entries(card.conjugations || {})) {
      for (const [tense, list] of Object.entries(tenses || {})) {
        (list || []).forEach((form, person) =>
          add(form, { kind: "conj", mood, tense, person }));
      }
    }
    return forms;
  }

  /* Inflect a distractor to the same form the blank takes, as far as the
     card data allows. adjusted=false means the dictionary form is shown
     and the UI must say so. */
  function inflect(card, info) {
    const w = norm(card.word);
    if (!info || info.kind === "base") return { label: card.word, adjusted: true };
    if (info.kind === "conj") {
      const form = card.conjugations?.[info.mood]?.[info.tense]?.[info.person];
      return form ? { label: form, adjusted: true }
                  : { label: card.word, adjusted: false };
    }
    if (info.kind === "participle") {
      return card.grammar?.pastParticiple
        ? { label: card.grammar.pastParticiple, adjusted: true }
        : { label: card.word, adjusted: false };
    }
    if (info.kind === "gerund") {
      return card.grammar?.gerundPresent
        ? { label: card.grammar.gerundPresent, adjusted: true }
        : { label: card.word, adjusted: false };
    }
    if (info.kind === "plural") {
      return { label: card.grammar?.plural || regularPlural(w), adjusted: true };
    }
    if (info.kind === "fem" || info.kind === "fem-plural") {
      const plural = info.kind === "fem-plural";
      if (w.endsWith("o")) return { label: w.slice(0, -1) + (plural ? "as" : "a"), adjusted: true };
      if (w.endsWith("a")) return { label: plural ? w + "s" : w, adjusted: true };
      /* -e / consonant adjectives are gender-invariant; plural is regular. */
      return { label: plural ? regularPlural(w) : w, adjusted: true };
    }
    return { label: card.word, adjusted: false };
  }

  const capitalizeLike = (label, sample) =>
    /^[A-ZÁÉÍÓÚÜÑ]/.test(sample || "")
      ? label.charAt(0).toLocaleUpperCase() + label.slice(1)
      : label;

  function posOf(card) {
    const p = String(card.grammar?.pos || "").toLowerCase();
    return ["verb", "noun", "adjective", "adverb"].includes(p) ? p : "other";
  }

  /* Distractors that keep exactly one defensible answer: no same meaning,
     no synonyms in either direction, no gloss sharing >=2 content tokens
     (checked in both languages). Prefer same level + part of speech.
     keysOf(card) returns the option keys that must stay unique. */
  function pickDistractors(target, all, keysOf, rng = Math.random) {
    const targetSyn = synonymSet(target);
    const targetTokens = { ja: glossTokens(target, "ja"), es: glossTokens(target, "es") };
    const targetSenses = new Set(
      [...senses(target, "ja"), ...senses(target, "es")].map(norm));
    const tiers = [[], [], []];
    for (const cand of all) {
      if (cand.id === target.id || norm(cand.word) === norm(target.word)) continue;
      if (targetSyn.has(norm(cand.word))) continue;
      if (synonymSet(cand).has(norm(target.word))) continue;
      if ([...senses(cand, "ja"), ...senses(cand, "es")].some((s) => targetSenses.has(norm(s)))) continue;
      if (overlapCount(targetTokens.ja, glossTokens(cand, "ja")) >= 2) continue;
      if (overlapCount(targetTokens.es, glossTokens(cand, "es")) >= 2) continue;
      const sameLevel = cand.level === target.level;
      const samePos = posOf(cand) === posOf(target);
      tiers[sameLevel && samePos ? 0 : (sameLevel || samePos) ? 1 : 2].push(cand);
    }
    const usedKeys = new Set(keysOf(target).map(norm));
    const picked = [];
    for (const tier of tiers) {
      for (const cand of shuffle(tier, rng)) {
        const keys = keysOf(cand).map(norm);
        if (keys.some((k) => usedKeys.has(k))) continue;
        keys.forEach((k) => usedKeys.add(k));
        picked.push(cand);
        if (picked.length === 3) return picked;
      }
    }
    return picked.length === 3 ? picked : null;
  }

  const TOKEN_RE = /[A-Za-zÁÉÍÓÚÜÑáéíóúüñ]+/g;

  /* Cloze only when the headword or an inflected form appears verbatim
     (whole token) in an example; otherwise null and caller falls back. */
  function findCloze(card, rng = Math.random) {
    const forms = formsOf(card);
    for (const example of shuffle(card.examples || [], rng)) {
      const sentence = example.es || "";
      const matches = [];
      for (const m of sentence.matchAll(TOKEN_RE)) {
        const info = forms.get(norm(m[0]));
        if (info) matches.push({ token: m[0], index: m.index, info });
      }
      if (!matches.length) continue;
      /* Prefer the longest matched form (a conjugated form over a short
         homograph token) so the blank is unambiguous. */
      matches.sort((a, b) => b.token.length - a.token.length);
      const hit = matches[0];
      return {
        example,
        blankForm: hit.token,
        info: hit.info,
        sentence: sentence.slice(0, hit.index) + "＿＿＿＿" +
          sentence.slice(hit.index + hit.token.length)
      };
    }
    return null;
  }

  function makeQuestion(card, all, preferCloze, rng = Math.random) {
    if (preferCloze) {
      const cloze = findCloze(card, rng);
      if (cloze) {
        const distractors = pickDistractors(card, all,
          (c) => [inflect(c, cloze.info).label], rng);
        if (distractors) {
          return {
            type: "cloze", cardId: card.id, cloze,
            optionIds: shuffle([card.id, ...distractors.map((d) => d.id)], rng)
          };
        }
      }
    }
    const distractors = pickDistractors(card, all,
      (c) => [senses(c, "ja")[0] || "", senses(c, "es")[0] || ""], rng);
    if (!distractors) return null;
    return {
      type: "meaning", cardId: card.id, cloze: null,
      optionIds: shuffle([card.id, ...distractors.map((d) => d.id)], rng)
    };
  }

  /* 10 questions per set, alternating cloze / meaning (cloze falls back to
     meaning when no example contains a verbatim form). */
  function buildQuestions(pool, all, count = 10, rng = Math.random) {
    const questions = [];
    for (const card of shuffle(pool, rng)) {
      if (questions.length >= count) break;
      const q = makeQuestion(card, all, questions.length % 2 === 0, rng);
      if (q) questions.push(q);
    }
    return questions;
  }

  function scopePool(scope, cards, gradeFn, bookmarkSet) {
    if (scope === "weak") return cards.filter((c) => ["again", "hard"].includes(gradeFn(c)));
    if (scope === "bookmarks") return cards.filter((c) => bookmarkSet.has(c.id));
    if (scope.startsWith("level:")) {
      const level = scope.slice(6);
      return cards.filter((c) => c.level === level);
    }
    return [...cards];
  }

  const api = { shuffle, senses, glossTokens, formsOf, inflect, regularPlural,
    pickDistractors, findCloze, makeQuestion, buildQuestions, scopePool, LEVELS_Q };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  if (typeof document === "undefined") return;

  /* ---------------- UI (browser only) ---------------- */
  const TEXT = {
    ja: {
      title: "10問クイズ", choose: "出題範囲を選んでください（意味4択と例文穴埋めが半々です）",
      all: "全カードから", weak: "苦手な語から", bookmarks: "ブックマークから",
      from: "から", question: "問", meaningPrompt: "この単語の意味は？",
      clozePrompt: "空欄に入る語は？", correct: "正解！", wrong: "不正解",
      answer: "答え", next: "次へ", result: "結果", missed: "間違えた語",
      noMissed: "全問正解です。素晴らしい！", retry: "同じ範囲でもう一度",
      scopes: "範囲を選び直す", history: "最近のスコア",
      dictForm: "※ 一部の選択肢は活用形に合わせられず、辞書形で表示しています。",
      example: "例文", senses: "意味（全義）"
    },
    es: {
      title: "Cuestionario de 10 preguntas",
      choose: "Elige el ámbito (mitad significados, mitad completar la frase)",
      all: "Todas las tarjetas", weak: "Palabras difíciles", bookmarks: "Favoritos",
      from: "", question: "Pregunta", meaningPrompt: "¿Qué significa esta palabra?",
      clozePrompt: "¿Qué palabra completa la frase?", correct: "¡Correcto!",
      wrong: "Incorrecto", answer: "Respuesta", next: "Siguiente",
      result: "Resultado", missed: "Palabras falladas",
      noMissed: "¡Todo correcto! ¡Enhorabuena!", retry: "Otra vez el mismo ámbito",
      scopes: "Elegir otro ámbito", history: "Puntuaciones recientes",
      dictForm: "※ Algunas opciones se muestran en forma de diccionario, sin ajustar la flexión.",
      example: "Ejemplo", senses: "Significado (todas las acepciones)"
    }
  };

  const quiz = { phase: "start", scope: "all", questions: [], index: 0,
    score: 0, missedIds: [], chosenId: null };
  const byId = (id) => state.words.find((w) => w.id === id);
  const t = () => TEXT[state.lang] || TEXT.ja;

  function loadHistory() {
    try { return JSON.parse(localStorage.getItem("esn_quiz_history") || "[]"); }
    catch { return []; }
  }
  function saveHistory() {
    const list = loadHistory();
    list.push({ date: new Date().toISOString(), scope: quiz.scope,
      score: quiz.score, total: quiz.questions.length });
    localStorage.setItem("esn_quiz_history", JSON.stringify(list.slice(-50)));
  }
  function historyHtml() {
    const list = loadHistory().slice(-5).reverse();
    if (!list.length) return "";
    const items = list.map((h) =>
      `<li>${esc(String(h.date).slice(0, 10))} · ${esc(h.scope)} · ${h.score}/${h.total}</li>`).join("");
    return `<div class="quiz-history"><h3 class="label">${t().history}</h3><ul>${items}</ul></div>`;
  }

  function startQuiz(scope) {
    const pool = scopePool(scope, state.words, gradeOf, state.bookmarks);
    quiz.scope = scope;
    quiz.questions = buildQuestions(pool, state.words, 10);
    quiz.index = 0; quiz.score = 0; quiz.missedIds = []; quiz.chosenId = null;
    quiz.phase = quiz.questions.length ? "question" : "start";
    renderQuiz();
  }

  function optionLabel(question, card) {
    if (question.type === "cloze") {
      const { label, adjusted } = inflect(card, question.cloze.info);
      return { label: capitalizeLike(label, question.cloze.blankForm), adjusted };
    }
    return { label: senses(card, state.lang)[0] || "", adjusted: true };
  }

  function renderStart(box) {
    const weakCount = scopePool("weak", state.words, gradeOf, state.bookmarks).length;
    const bookmarkCount = scopePool("bookmarks", state.words, gradeOf, state.bookmarks).length;
    const levelButtons = LEVELS_Q.map((level) => {
      const count = scopePool("level:" + level, state.words, gradeOf, state.bookmarks).length;
      return `<button class="quiz-scope" type="button" data-quiz-scope="level:${level}" ${count < 4 ? "disabled" : ""}>${level}${t().from}（${count}）</button>`;
    }).join("");
    box.innerHTML = `
      <h2 class="word">${t().title}</h2>
      <p class="quiz-note">${t().choose}</p>
      <div class="quiz-scopes">
        <button class="quiz-scope primary" type="button" data-quiz-scope="all">${t().all}（${state.words.length}）</button>
        <button class="quiz-scope" type="button" data-quiz-scope="weak" ${weakCount < 4 ? "disabled" : ""}>${t().weak}（${weakCount}）</button>
        <button class="quiz-scope" type="button" data-quiz-scope="bookmarks" ${bookmarkCount < 4 ? "disabled" : ""}>${t().bookmarks}（${bookmarkCount}）</button>
        ${levelButtons}
      </div>
      ${historyHtml()}`;
    box.querySelectorAll("[data-quiz-scope]").forEach((b) =>
      b.addEventListener("click", () => startQuiz(b.dataset.quizScope)));
  }

  function renderQuestion(box) {
    const question = quiz.questions[quiz.index];
    const card = byId(question.cardId);
    const answered = quiz.chosenId !== null;
    const options = question.optionIds.map((id) => {
      const { label } = optionLabel(question, byId(id));
      const cls = answered
        ? (id === question.cardId ? " correct" : id === quiz.chosenId ? " wrong" : "")
        : "";
      return `<button class="quiz-choice${cls}" type="button" data-quiz-choice="${esc(id)}" ${answered ? "disabled" : ""}>${esc(label)}</button>`;
    }).join("");
    const anyUnadjusted = question.type === "cloze" && question.optionIds.some(
      (id) => !optionLabel(question, byId(id)).adjusted);
    const prompt = question.type === "cloze"
      ? `<p class="quiz-prompt-label">${t().clozePrompt}</p><p class="quiz-sentence">${esc(question.cloze.sentence)}</p>`
      : `<p class="quiz-prompt-label">${t().meaningPrompt}</p><h2 class="word">${esc(card.word)} <span class="ipa">${esc(card.ipa)}</span></h2>`;
    let feedback = "";
    if (answered) {
      const ok = quiz.chosenId === question.cardId;
      const example = question.cloze?.example || card.examples?.[0];
      feedback = `
        <div class="quiz-feedback ${ok ? "ok" : "ng"}">
          <p class="quiz-verdict">${ok ? t().correct : t().wrong}</p>
          <p><strong>${esc(card.word)}</strong> — ${esc(senses(card, state.lang).join("；"))}</p>
          ${example ? `<p class="example">${esc(example.es)}</p>${state.lang === "ja" ? `<p class="translation">${esc(example.ja)}</p>` : ""}` : ""}
          <div class="grade-box"><span>${I18N[state.lang].rate}</span>
            <div class="grades">${["again", "hard", "good", "known"].map((g) =>
              `<button class="grade ${gradeOf(card) === g ? "active" : ""}" data-quiz-grade="${g}" type="button">${I18N[state.lang][g]}</button>`).join("")}
            </div></div>
          <button class="quiz-scope primary" type="button" data-quiz-next>${t().next}</button>
        </div>`;
    }
    box.innerHTML = `
      <p class="quiz-progress">${t().question} ${quiz.index + 1} / ${quiz.questions.length}</p>
      ${prompt}
      <div class="quiz-choices">${options}</div>
      ${anyUnadjusted ? `<p class="quiz-note">${t().dictForm}</p>` : ""}
      ${feedback}`;
    box.querySelectorAll("[data-quiz-choice]").forEach((b) =>
      b.addEventListener("click", () => {
        if (quiz.chosenId !== null) return;
        quiz.chosenId = b.dataset.quizChoice;
        if (quiz.chosenId === question.cardId) quiz.score++;
        else quiz.missedIds.push(question.cardId);
        renderQuiz();
      }));
    box.querySelectorAll("[data-quiz-grade]").forEach((b) =>
      b.addEventListener("click", () => {
        const days = { again: 0, hard: 1, good: 4, known: 14 }[b.dataset.quizGrade];
        state.progress[card.id] = { grade: b.dataset.quizGrade, due: Date.now() + days * 86400000 };
        save();
        box.querySelectorAll("[data-quiz-grade]").forEach((other) =>
          other.classList.toggle("active", other === b));
      }));
    box.querySelector("[data-quiz-next]")?.addEventListener("click", () => {
      quiz.index++; quiz.chosenId = null;
      if (quiz.index >= quiz.questions.length) { quiz.phase = "result"; saveHistory(); }
      renderQuiz();
    });
  }

  function renderResult(box) {
    const missed = quiz.missedIds.map(byId).filter(Boolean);
    box.innerHTML = `
      <h2 class="word">${t().result}: ${quiz.score} / ${quiz.questions.length}</h2>
      ${missed.length
        ? `<h3 class="label">${t().missed}</h3><ul class="quiz-missed">${missed.map((c) =>
            `<li><strong>${esc(c.word)}</strong> — ${esc(senses(c, state.lang).join("；"))}</li>`).join("")}</ul>`
        : `<p class="quiz-note">${t().noMissed}</p>`}
      <div class="quiz-scopes">
        <button class="quiz-scope primary" type="button" data-quiz-retry>${t().retry}</button>
        <button class="quiz-scope" type="button" data-quiz-scopes>${t().scopes}</button>
      </div>
      ${historyHtml()}`;
    box.querySelector("[data-quiz-retry]").addEventListener("click", () => startQuiz(quiz.scope));
    box.querySelector("[data-quiz-scopes]").addEventListener("click", () => {
      quiz.phase = "start"; renderQuiz();
    });
  }

  function renderQuiz() {
    const host = $("#cards");
    if (!host) return;
    host.innerHTML = `<section class="card quiz-card" id="quizCard"></section>`;
    const box = $("#quizCard");
    if (quiz.phase === "question") renderQuestion(box);
    else if (quiz.phase === "result") renderResult(box);
    else renderStart(box);
  }
  window.renderQuiz = renderQuiz;
})();
