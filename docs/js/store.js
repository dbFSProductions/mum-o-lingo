// Persistence. Ported from Xerra and simplified for a one-language course.
//
// Metadata (custom phrases, attempts, progress, settings) lives in
// localStorage as JSON. Audio blobs live in IndexedDB, the only place iOS
// Safari will hold binary data of any size.
//
// Course phrases are NOT stored here — they live in content.js as code, with
// stable ids that attempts reference. Only Mum's own added phrases, her edits
// to course phrases (as overrides), her stars and her results are data. That
// removes Xerra's whole seeding/versioning machinery.
//
// iOS can evict a web app's storage after long disuse. Anything you'd be sad
// to lose should be exported from Settings.

import { COURSE_LANGUAGE, COURSE_PHRASES } from "./content.js";

const KEYS = {
  phrases: "mumolingo.phrases",
  attempts: "mumolingo.attempts",
  progress: "mumolingo.progress",
  settings: "mumolingo.settings",
  favourites: "mumolingo.favourites",
  overrides: "mumolingo.overrides",
  notes: "mumolingo.notes",
  replies: "mumolingo.replies",
  past: "mumolingo.past",
  purgedAudio: "mumolingo.purgedAudio",
  leftoverAudio: "mumolingo.leftoverAudio",
  aboutMe: "mumolingo.aboutMe",
  match: "mumolingo.match",
  build: "mumolingo.build",
  reviewAside: "mumolingo.reviewAside",
};

// The fields an edit can touch. Course phrases are code, so editing one is
// stored as an override keyed by phrase id rather than as a copy — content.js
// stays the source of truth, and a later course revision still reaches every
// phrase Mum hasn't personally changed.
const EDITABLE = [
  "text",
  "translation",
  "focusNote",
  "situation",
  "usageNote",
  /* The keyword-picture pair — see the Palabras unit in content.js. They are
     editable like anything else on a card, and deliberately so: a picture you
     invented yourself outlasts one you were handed, so the course's version is
     a starting point and "Reset to the original" is the way back from a worse
     one. Any card can carry them, not just a Palabras word — Mum can hang a
     picture on a word inside a phrase she keeps losing. */
  "sounds",
  "picture",
  /* And which colour that picture paints the object — see `genderOf` below.
     A course card gets its gender from its own article and needs no override,
     but a card whose article lies (`el agua` is feminine) does, and an override
     that isn't in this list is dropped on save without a word. */
  "gender",
];

/* Cards the assistant writes about Mum's own life, from an English interview.
   They are ordinary cards of hers in every way — they drill, star, score,
   level up, export, edit and delete like anything she typed into Add — so
   this is a name they carry in `deck`, not a flag anything has to test for.
   The one thing it buys is a unit of their own on the path; a card with no
   `deck` at all is a Lo tuyo card, which is every card that predates this. */
export const ABOUT_DECK = "Sobre mí";

/* Where a phrase asked for in the moment is filed. An ordinary deck name like
   ABOUT_DECK, and it buys exactly the same one thing: a section of its own to
   be listed in. `ownUnit` skips both, or a Quick card would appear twice — once
   behind its tile and once on the path under "Lo tuyo". */
export const QUICK_DECK = "Quick";

/* And where a word you add yourself is filed. The Palabras unit is course
   content in content.js and cannot be added to, so your own words need a pile
   of their own — which the Words section then shows underneath the course
   unit. An ordinary deck name, like the two above. */
export const WORDS_DECK = "Words";

/* Level two. A card is read aloud until it has been said well four times;
   after that the drill shows only the English and Mum has to produce the
   Spanish from memory. Trying to remember is the part that makes it stick —
   reading it off the screen a hundredth time doesn't.

   Was two, which turned out to be quick: two good goes on the same morning
   promoted a card that hadn't been away from the screen long enough to have
   been remembered rather than just repeated. Nothing stores the level — it is
   computed live from the attempts — so raising this demotes the cards that
   only just cleared the old line, which is the intended effect and not a
   migration to write. Xerra uses the same number; keep them in step. */
export const RECALL_AFTER = 4;
const RECALL_PASS = 75; // the same "understandable" line the lesson banner uses
/* Goes kept in full for each phrase; older ones are folded into
   `library.past` (see `library.prune`). */
export const ATTEMPTS_KEEP = 5;
// How long a recording no go points at is kept, in case its go comes back.
export const LEFTOVER_DAYS = 30;

/* Review (v45), from Xerra — see `library.reviewOf`. The ladder in days: a
   good day is a rung up, a day with a miss in it two rungs down, and three
   miss days running rest the card a week. */
const REVIEW_DAYS = [1, 2, 4, 8, 16, 32, 64];
const REVIEW_STEP_BACK = 2;
const REVIEW_REST_AFTER = 3;
const REVIEW_REST_DAYS = 7;
/* A card shown in Review and skipped is put away this many days. */
export const REVIEW_ASIDE_DAYS = 3;
/* The day's review: ten cards, a few minutes — Xerra's and Deb-o-lingo's. */
export const REVIEW_CAP = 10;

/* Dot in a box, or line — the shape of a past sentence, ported from Deb-o-lingo
   (which took it from Xerra). A **dot in a box** is an event with a shut box of
   time round it (*preterite*); a **line** is a stretch of past with no box —
   a habit, a state, a background (*imperfect*); and a **line reaching now** is
   a stretch of time that still has today inside it (*present perfect*). On the
   El pasado lessons the drill asks which shape the sentence is *before* it will
   show the Spanish — deciding from the meaning alone is the thing that
   transfers to speaking, where the decision comes before the words.

   The one association these lessons exist to build is ending ↔ shape — the
   line IS -aba/-ía — so `endings` is not a footnote here the way `term` is:
   the gate prints it in bold on every choice button and the verdict says it
   in big print (`.aspect-endings` in app.css). That emphasis came with the
   feature from Deb-o-lingo; Xerra keeps term and endings on one quiet line.
   One fixed language, so `endings` are plain strings where Xerra keys them by
   locale.

   The two `base` shapes are always offered — dot-or-line is the question every
   past sentence poses — and the present perfect joins only in a lesson that
   actually contains one, so a lesson's contents are load-bearing. */
export const ASPECTS = {
  dot: {
    /* Square brackets because the box is shut — against the present perfect's
       round ones, which are a stretch of time still open into now. */
    mark: "[●]",
    label: "A dot in a box",
    gloss: "an event in a time-boxed past",
    term: "preterite (simple past)",
    endings: "-é · -ó · -í — stress at the very end",
    base: true,
  },
  line: {
    mark: "▬▬",
    label: "A line",
    gloss: "a habit, a state, a background",
    term: "imperfect",
    endings: "-aba · -ía — always the line",
    base: true,
  },
  /* A line back in the past, dashed forward into the dot of now; the brackets
     are the stretch of time — today, this week — that still has now inside it.
     That bracket is what chooses it over the preterite in Spain. */
  presentPerfect: {
    mark: "(▬···●)",
    label: "A line reaching now",
    gloss: "in a stretch of time that includes today",
    term: "present perfect",
    endings: "he · has · ha + -ado / -ido — the 'I have gone / eaten' one",
  },
};

/* Which shapes the gate offers: the base pair always, anything else only when
   the queue in front of Mum actually contains it. A choice that is never the
   answer anywhere in the lesson is noise read past every time. */
export function aspectChoices(queue) {
  const inPlay = new Set((queue ?? []).map((p) => p?.aspect).filter((key) => ASPECTS[key]));
  return Object.keys(ASPECTS).filter((key) => ASPECTS[key].base || inPlay.has(key));
}

/* The shape this card asks about — the table entry plus the card's own note
   saying why *this* sentence is that shape. Null for every card without an
   aspect, which is every card outside the El pasado lessons. */
export function aspectOf(phrase) {
  const key = phrase?.aspect;
  if (!key || !ASPECTS[key]) return null;
  return { key, ...ASPECTS[key], note: phrase.aspectNote || null };
}

const DB_NAME = "mumolingo";
/* Bumped to 2 for the pictures store. The upgrade handler creates whatever is
   missing rather than assuming a fresh database, so an existing install keeps
   its recordings and its cached model audio and simply gains the third box. */
const DB_VERSION = 2;
const STORE_MODEL = "modelAudio";
const STORE_RECORDINGS = "recordings";
const STORE_PICTURES = "pictures";

// ---------------------------------------------------------------- IndexedDB

let dbPromise = null;

function openDB() {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_MODEL)) db.createObjectStore(STORE_MODEL);
      if (!db.objectStoreNames.contains(STORE_RECORDINGS)) db.createObjectStore(STORE_RECORDINGS);
      if (!db.objectStoreNames.contains(STORE_PICTURES)) db.createObjectStore(STORE_PICTURES);
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  return dbPromise;
}

async function idbPut(store, key, value) {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(store, "readwrite");
    tx.objectStore(store).put(value, key);
    tx.oncomplete = resolve;
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error ?? new DOMException("The write was stopped.", "AbortError"));
  });
}

async function idbGet(store, key) {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(store, "readonly");
    const request = tx.objectStore(store).get(key);
    request.onsuccess = () => resolve(request.result || null);
    request.onerror = () => reject(request.error);
  });
}

async function idbDelete(store, key) {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(store, "readwrite");
    tx.objectStore(store).delete(key);
    tx.oncomplete = resolve;
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error ?? new DOMException("The write was stopped.", "AbortError"));
  });
}

/* Many keys in one transaction: all go or none do. */
async function idbDeleteMany(store, keys) {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(store, "readwrite");
    for (const key of keys) tx.objectStore(store).delete(key);
    tx.oncomplete = resolve;
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error ?? new DOMException("The write was stopped.", "AbortError"));
  });
}
async function idbKeys(store) {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(store, "readonly");
    const request = tx.objectStore(store).getAllKeys();
    request.onsuccess = () => resolve(request.result || []);
    request.onerror = () => reject(request.error);
  });
}

async function idbClear(store) {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(store, "readwrite");
    tx.objectStore(store).clear();
    tx.oncomplete = resolve;
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error ?? new DOMException("The write was stopped.", "AbortError"));
  });
}

/* Blue for masculine, pink for feminine — the gender cue inside a keyword
   picture.

   Every mnemonic system that teaches gendered nouns bakes a fixed cue into the
   scene: Linkword puts a boxer in every masculine one and perfume in every
   feminine one, Fluent Forever puts the two genders in two different rooms.
   Colour is the popular one and it is the weakest of the three as prose — a
   colour is not an event. What rescues it here is that these scenes get
   *drawn*: `picture` is a sentence and the drawing is made from that sentence,
   so "the fork is pink" is a thing the image model can put on the screen and a
   thing you can see in a thumbnail without reading a word.

   What is coloured is the object the word names, never the whole scene. One
   pink fork is a hook; a pink wash over everything competes with the picture it
   is supposed to be marking.

   The gender is read off the card's own article, so no course content had to
   learn about it and a noun typed into the editor gets the cue for free.
   `phrase.gender` overrides that where the article lies. Ported from Xerra,
   whose table covers three languages; this one is Spanish. */
/* `article` is what the learner actually reaches for. "Masculine" is the
   grammar word for it, and useful in the picture cue, but when you are filing a
   word the question in your head is "el or la?" — so that is what the field
   asks, with the colour it paints beside it. */
export const GENDERS = {
  m: { label: "masculine", colour: "blue", article: "el" },
  f: { label: "feminine", colour: "pink", article: "la" },
};

const ARTICLE_GENDER = new Map([
  ["el", "m"], ["los", "m"], ["un", "m"], ["unos", "m"],
  ["la", "f"], ["las", "f"], ["una", "f"], ["unas", "f"],
]);

/* Feminine nouns that take `el` in the singular because they open on a stressed
   a-: it is *el agua fría*, and a cue that painted the water blue would teach
   the wrong agreement. This is the trap Spanish has where Catalan has `l'` —
   the word whose gender you cannot read off the article in front of it.
   Deliberately the common ones rather than a lexicon: the editor's own field is
   the answer for anything past them. */
const EL_BUT_FEMININE = new Set([
  "agua", "alma", "ala", "arma", "aula", "área", "águila", "hacha", "hambre",
]);

/** "m", "f", or null for a card that isn't a gendered noun. */
export function genderOf(phrase) {
  if (phrase?.gender && GENDERS[phrase.gender]) return phrase.gender;
  const text = (phrase?.text ?? "").trim();
  /* Only a noun phrase is read for its article. "La cuenta, por favor" also
     starts with "la", and a sentence is not a thing with a gender to paint — so
     anything punctuated like a sentence, or longer than an article and a word
     or two, is left alone rather than guessed at. An explicit `gender` above
     overrides this, which is how a card can opt in regardless. */
  const words = text.split(/\s+/);
  if (words.length > 3 || /[.,;:!?¿¡]/.test(text)) return null;
  const gender = ARTICLE_GENDER.get(words[0]?.toLowerCase());
  if (gender === "m" && EL_BUT_FEMININE.has(words[1]?.toLowerCase())) return "f";
  return gender || null;
}

export const audioStore = {
  putModel: (key, blob) => idbPut(STORE_MODEL, key, blob),
  getModel: (key) => idbGet(STORE_MODEL, key),
  putRecording: (key, blob) => idbPut(STORE_RECORDINGS, key, blob),
  getRecording: (key) => idbGet(STORE_RECORDINGS, key),
  deleteRecording: (key) => idbDelete(STORE_RECORDINGS, key),
  deleteRecordings: (keys) => idbDeleteMany(STORE_RECORDINGS, keys),
  recordingKeys: () => idbKeys(STORE_RECORDINGS),
  clearModelCache: () => idbClear(STORE_MODEL),

  putPicture: (key, blob) => idbPut(STORE_PICTURES, key, blob),
  getPicture: (key) => idbGet(STORE_PICTURES, key),
  deletePicture: (key) => idbDelete(STORE_PICTURES, key),
  clearPictures: () => idbClear(STORE_PICTURES),

  async usage() {
    if (!navigator.storage?.estimate) return null;
    const { usage, quota } = await navigator.storage.estimate();
    return { usage, quota };
  },
};

// ------------------------------------------------------------------ helpers

function readJSON(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

/* A write the phone refuses (storage full, mostly) used to be a console
   warning and nothing else: the screen showed the change, the phone never
   kept it, and an import said "Imported." over a half-written library. Now
   every failure is counted and handed to `storageHealth.onFailure`, which
   the app points at a toast, and `importJSON` reads the count to know
   whether to roll back. From Xerra's v181–v182. */
export const storageHealth = {
  failures: 0,
  lastError: null,
  onFailure: null,
  /* Set once a restore has been rolled back. Memory then holds the backup
     that did not fit while the disk holds the library as it was, and any save
     before the reload would put the one over the other. */
  frozen: false,
};

function writeJSON(key, value) {
  if (storageHealth.frozen) return false;
  try {
    localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch (error) {
    console.warn("Storage write failed", error);
    storageHealth.failures += 1;
    storageHealth.lastError = error;
    try {
      storageHealth.onFailure?.(key, error);
    } catch {
      // The reporter must never be the thing that breaks the save path.
    }
    return false;
  }
}

/** A restore that was rolled back: what is on disk is the library as it was. */
export class RestoreFailed extends Error {}

/* A backup is checked whole before any of it replaces anything — a null in
   a list used to be stored and then stop the app at its next start. Returns
   the problem, or null. */
/* Every backup says which app wrote it (`app`, the storage prefix) and in
   what shape (`format`). The four family apps keep much the same fields, so
   before this a Mum-o-lingo backup restored into Dad-o-lingo replaced his
   library with hers (Codex's review). A file that names another app is
   refused; one that names none was written before the tag, and Settings says
   it cannot tell where it came from. */
export const BACKUP_APP = "mumolingo";
/* 2 (v50): older goes arrive folded in `past`. An app that didn't know the
   field would drop them, and the levels with them, so it must refuse the file.
   Format 1 is still read. */
export const BACKUP_FORMAT = 2;
const BACKUP_NAMES = {
  xerra: "fin·o·lingo",
  debolingo: "Deb-o-lingo",
  mumolingo: "Mum-o-lingo",
  dadolingo: "Dad-o-lingo",
};

const isRecord = (item) => Boolean(item) && typeof item === "object" && !Array.isArray(item);
const isListOfRecords = (list) => Array.isArray(list) && list.every(isRecord);
/* An edit to a course card: the fields it changes, each a string or null. */
const isEdit = (edit) => isRecord(edit) && Object.values(edit).every((value) => value == null || typeof value === "string");
/* The shape of what is kept beside a phrase, by phrase id. */
const BESIDE = { overrides: isEdit, notes: isListOfRecords, replies: isListOfRecords };

/** A stored map by phrase id, with any entry of the wrong shape dropped. */
const cleanMap = (data, fits) => Object.fromEntries(Object.entries(isRecord(data) ? data : {}).filter(([, value]) => fits(value)));

/* The older goes, folded (`library.past`), as this app writes them. Anything
   else is refused: read past, it would quietly cost the levels they hold up. */
const isPast = (p) =>
  isRecord(p) &&
  [p.n, p.good, p.rung, p.missRun].every(Number.isFinite) &&
  [p.best, p.first, p.last].every((value) => value == null || Number.isFinite(value)) &&
  (p.day == null || typeof p.day === "string");

export function backupProblem(parsed) {
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return "That isn't a backup file.";
  /* A file with neither tag was written before them (legacy). One with
     either must have both, well formed (Codex, #177): a tagged file with no
     format, or a string for one, is not a backup this code wrote. */
  const tagged = parsed.app != null || parsed.format != null;
  if (tagged && parsed.app !== BACKUP_APP) {
    if (typeof parsed.app !== "string" || !parsed.app) return "That backup doesn't say which app it is from.";
    return `That is a backup from ${BACKUP_NAMES[parsed.app] ?? String(parsed.app)}, not Mum-o-lingo.`;
  }
  if (tagged && !(Number.isInteger(parsed.format) && parsed.format >= 1)) return "That backup's version is damaged.";
  if (tagged && parsed.format > BACKUP_FORMAT) {
    return "That backup was made by a newer version of the app. Update first (Settings → Version).";
  }
  if (!tagged && Array.isArray(parsed.phrases)) return "That looks like a backup from fin·o·lingo, not Mum-o-lingo.";
  if (!Array.isArray(parsed.customPhrases) && !Array.isArray(parsed.attempts)) {
    return "That doesn't look like a Mum-o-lingo backup.";
  }
  for (const field of ["customPhrases", "attempts", "favourites"]) {
    if (parsed[field] !== undefined && !Array.isArray(parsed[field])) return `The ${field} in that file are damaged.`;
  }
  const ids = new Set();
  for (const [i, phrase] of (parsed.customPhrases ?? []).entries()) {
    const strings = ["deck", "translation", "focusNote", "picture", "sounds", "situation", "usageNote", "gender"];
    const ok =
      phrase && typeof phrase === "object" && typeof phrase.id === "string" && phrase.id && typeof phrase.text === "string" &&
      !strings.some((key) => phrase[key] != null && typeof phrase[key] !== "string");
    if (!ok) return `Phrase ${i + 1} in that file is damaged.`;
    if (ids.has(phrase.id)) return `Two phrases in that file share an id (${phrase.id}).`;
    ids.add(phrase.id);
  }
  for (const [i, attempt] of (parsed.attempts ?? []).entries()) {
    if (!attempt || typeof attempt !== "object" || typeof attempt.id !== "string" || typeof attempt.phraseID !== "string") {
      return `Attempt ${i + 1} in that file is damaged.`;
    }
    if (attempt.words != null && !isListOfRecords(attempt.words)) return `Attempt ${i + 1} in that file is damaged (its words).`;
  }
  for (const key of ["overrides", "notes", "replies", "progress", "reviewAside"]) {
    const v = parsed[key];
    if (v != null && (typeof v !== "object" || Array.isArray(v))) return `The ${key} in that file are damaged.`;
  }
  for (const [key, fits] of Object.entries(BESIDE)) {
    if (!Object.values(parsed[key] ?? {}).every(fits)) return `The ${key} in that file are damaged.`;
  }
  // Every backup in format 2 carries them; an earlier one never does.
  if (parsed.past !== undefined || parsed.format >= 2) {
    if (!isRecord(parsed.past) || !Object.values(parsed.past).every(isPast)) return "The older goes in that file are damaged.";
  }
  return null;
}

/* The one number the app shows and judges by: how the whole phrase went.

   Ported from Deb-o-lingo's v76 and v77. It was the weakest word — one
   stubborn sound failed the whole card, every time, and Deb found that
   disheartening; but averaging Azure's *word* scores instead let a broad
   English accent through at 90 and more, because Azure's word score is far
   kinder than the sounds inside it. Measured on one phone's takes of eight café
   phrases, each said three ways (best effort, a UK guiri accent, an
   Englishman's American doing bad Spanish): "vaso" in the guiri take was a
   word score of 94 over sounds of 74, 75, 41 and 11. So:

   - **each word is the mean of its sounds** (`wordScore`) — Azure's per-
     phoneme accuracy — falling back to its word score when Azure gave no
     sounds. A word marked omitted counts zero; a word marked inserted (said
     but not in the card) is not part of the card and is left out;
   - **the phrase is the mean of its words** (`wordsScore`);
   - **the melody can only take off**, never add: below MELODY_FREE (60) on
     `attempt.intonation` the score loses a fifth of the shortfall — a tune
     at 0 costs 12. It was +20% of the score in v76, which gave silence a
     melody of 100 and twenty free points; and on those takes the melody of
     a best effort ranged 49–100, too noisy to hand out credit on. It counts
     only when Azure heard at least one word.

   On those takes: best effort 72–100 (mean 92), the guiri 12–73 (57), the
   impression 0–79 (41). `notes/drill.md`.

   Every attempt is read this way, the old ones included: sounds have been
   stored on every scored attempt since the first version. Azure's aggregates
   are the fallback for an attempt that somehow has no words.

   Xerra keeps the weakest word. This is Deb-o-lingo's, kept in step with it. */
export const MELODY_FREE = 60;
export const MELODY_WEIGHT = 0.2;

/** One word's score, 0–100, or null if it has none (or is not in the card). */
export function wordScore(word) {
  if (!word || word.errorType === "Insertion") return null;
  if (word.errorType === "Omission") return 0;
  const sounds = (word.phonemes ?? []).map((p) => p.score).filter((v) => typeof v === "number");
  if (sounds.length) return sounds.reduce((a, b) => a + b, 0) / sounds.length;
  // An older go: the sounds have been let go and their mean kept (`slimWord`).
  if (typeof word.soundScore === "number") return word.soundScore;
  return typeof word.score === "number" ? word.score : null;
}

/* A word without its sound-by-sound detail, which is most of what a go weighs
   and is only ever shown on the go just made. The score is read off the sounds,
   so their mean stays: without it the word would fall back to Azure's own
   score, which is far kinder, and old goes would quietly go up. */
function slimWord({ phonemes, ...word }) {
  const score = wordScore({ ...word, phonemes });
  return (phonemes ?? []).some((p) => typeof p.score === "number") && score != null ? { ...word, soundScore: score } : word;
}

export function wordsScore(attempt) {
  const scores = (attempt?.words ?? []).map(wordScore).filter((score) => typeof score === "number");
  if (scores.length) return scores.reduce((a, b) => a + b, 0) / scores.length;
  return attempt?.accuracy ?? attempt?.overall ?? null;
}

export function attemptScore(attempt) {
  const words = wordsScore(attempt);
  if (words == null) return null;
  const melody = attempt?.intonation;
  const heard = (attempt?.words ?? []).some((w) => w.errorType !== "Omission" && w.errorType !== "Insertion");
  if (typeof melody !== "number" || !heard) return words;
  return Math.max(0, words - MELODY_WEIGHT * Math.max(0, MELODY_FREE - melody));
}

/** True when Azure ran and heard no speech. A go that could not be scored for
    any other reason (no key, no signal) is not marked and still counts as said. */
export function attemptScoringFailed(attempt) {
  return Boolean(attempt?.scoringFailed);
}

export function uid() {
  return (crypto.randomUUID?.() ?? String(Date.now() + Math.random())).toString();
}

/** Local calendar day as YYYY-MM-DD — streaks care about Mum's days, not UTC's. */
function localDay(date = new Date()) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

/** A YYYY-MM-DD this many local days after another. */
function dayPlus(day, days) {
  const [y, m, d] = day.split("-").map(Number);
  return localDay(new Date(y, m - 1, d + days));
}

// ------------------------------------------------------------------ library
//
// Custom phrases + attempts. Course phrases come in via content.js but share
// the same attempt history, keyed by phrase id.

/* A go Azure heard nothing in (`scoringFailed`) is neither a good one nor a
   miss. Any other counts: a scored one if it passed, an unscored one on its own. */
const wasHeard = (attempt) => !attempt?.scoringFailed;
const isMiss = (attempt) => attemptScore(attempt) != null && attemptScore(attempt) < RECALL_PASS;

/** One finished day on the review ladder. */
const climb = ({ rung, missRun }, missed) =>
  missed
    ? { rung: Math.max(0, rung - REVIEW_STEP_BACK), missRun: missRun + 1 }
    : { rung: Math.min(rung + 1, REVIEW_DAYS.length), missRun: 0 };

/** Add one go to a phrase's summary of old ones. Oldest first. */
function foldAttempt(past, attempt) {
  const next = { ...(past ?? { n: 0, good: 0, best: null, first: null, last: null, rung: 0, missRun: 0, day: null, missed: false }) };
  next.n += 1;
  if (wasHeard(attempt) && !isMiss(attempt)) next.good += 1;
  const score = attemptScore(attempt);
  if (typeof score === "number") {
    next.best = Math.max(next.best ?? 0, score);
    next.first ??= score;
  }
  const at = new Date(attempt.recordedAt);
  if (!wasHeard(attempt) || Number.isNaN(at.getTime())) return next;
  const day = localDay(at);
  if (next.day !== day) {
    if (next.day) Object.assign(next, climb(next, next.missed));
    next.day = day;
    next.missed = false;
  }
  next.missed ||= isMiss(attempt);
  next.last = at.getTime();
  return next;
}

/** A stored or imported `past`, with anything not shaped like one dropped. */
function cleanPast(data) {
  const past = {};
  const number = (value) => (typeof value === "number" && Number.isFinite(value) ? value : null);
  for (const [id, p] of Object.entries(isRecord(data) ? data : {})) {
    if (!isRecord(p)) continue;
    past[id] = {
      n: number(p.n) ?? 0,
      good: number(p.good) ?? 0,
      best: number(p.best),
      first: number(p.first),
      last: number(p.last),
      rung: number(p.rung) ?? 0,
      missRun: number(p.missRun) ?? 0,
      day: typeof p.day === "string" ? p.day : null,
      missed: p.missed === true,
    };
  }
  return past;
}

/* What is on disk under some keys, and putting it back. Every key is cleared
   before any is written: the strings fitted together before, and one at a time
   the first could be refused while a longer second was still there. Returns
   the keys that did not go back. */
const storedStrings = (keys) => Object.fromEntries(keys.map((key) => [key, localStorage.getItem(key)]));

function putBack(stored) {
  for (const key of Object.keys(stored)) localStorage.removeItem(key);
  const lost = [];
  for (const [key, value] of Object.entries(stored)) {
    if (value === null) continue;
    try {
      localStorage.setItem(key, value);
    } catch {
      // Checked below.
    }
    if (localStorage.getItem(key) !== value) lost.push(key);
  }
  if (lost.length) console.warn("Couldn't put back", lost);
  return lost;
}

export const library = {
  customPhrases: [],
  attempts: [],
  favourites: [], // phrase ids — course and custom alike
  overrides: {}, // course phrase id -> the fields Mum has changed
  /* Two more stores keyed by phrase id, for the same reason favourites is one:
     a course phrase is code, so anything Mum accumulates against it has to
     live beside it rather than on it. Neither is an *edit*, so neither belongs
     in `overrides` — an override is a diff against content.js that "Reset to
     the original" throws away, and losing the answer you kept about a phrase
     because you reset its wording would be wrong. */
  notes: {}, // phrase id -> answers kept from a chat
  replies: {}, // phrase id -> what you might hear back

  load() {
    // Anything not shaped like a record is dropped at the door (from Xerra).
    const own = readJSON(KEYS.phrases, []);
    const attempts = readJSON(KEYS.attempts, []);
    this.customPhrases = (Array.isArray(own) ? own : []).filter(
      (p) => p && typeof p === "object" && typeof p.id === "string" && typeof p.text === "string"
    );
    this.attempts = (Array.isArray(attempts) ? attempts : []).filter(
      (a) => a && typeof a === "object" && typeof a.phraseID === "string"
    );
    for (const a of this.attempts) if (a.words != null && !isListOfRecords(a.words)) a.words = [];
    this.past = cleanPast(readJSON(KEYS.past, {}));
    // First, so a full phone has room again before anything below saves.
    this.prune();
    this.clearPurgedAudio();
    const favourites = readJSON(KEYS.favourites, []);
    this.favourites = Array.isArray(favourites) ? favourites : [];
    for (const [key, fits] of Object.entries(BESIDE)) this[key] = cleanMap(readJSON(KEYS[key], {}), fits);
    this.loadAside(readJSON(KEYS.reviewAside, {}));
  },

  saveCustom() {
    return writeJSON(KEYS.phrases, this.customPhrases);
  },
  saveAttempts() {
    return writeJSON(KEYS.attempts, this.attempts);
  },
  saveFavourites() {
    return writeJSON(KEYS.favourites, this.favourites);
  },
  saveOverrides() {
    return writeJSON(KEYS.overrides, this.overrides);
  },
  saveNotes() {
    return writeJSON(KEYS.notes, this.notes);
  },
  saveReplies() {
    return writeJSON(KEYS.replies, this.replies);
  },

  /** A stored phrase as the app should see it: edits applied, star, notes and
      replies attached. Everything that reads a phrase goes through here. */
  decorate(phrase) {
    return {
      ...phrase,
      ...(this.overrides[phrase.id] ?? {}),
      favourite: this.favourites.includes(phrase.id),
      notes: this.notes[phrase.id] ?? [],
      /* Hers first (fetched from the assistant, or kept); else any the
         course card carries (v44: the chicken stall's). */
      replies: this.replies[phrase.id] ?? phrase.replies ?? [],
    };
  },

  coursePhrases() {
    return COURSE_PHRASES.map((p) => this.decorate(p));
  },

  ownPhrases() {
    return this.customPhrases.map((p) => this.decorate(p));
  },

  /** Every phrase — course first, then Mum's own. */
  allPhrases() {
    return [...this.coursePhrases(), ...this.ownPhrases()];
  },

  /** Only the ones there's actually something to say — see captures below. */
  drillable() {
    return this.allPhrases().filter((p) => p.text.trim());
  },

  /* A card can be jotted down in English with the Spanish left blank, to be
     filled in later. It's a real phrase in every other way, but there's
     nothing to speak yet, so it stays out of every drill queue. */
  captures() {
    return this.ownPhrases().filter((p) => !p.text.trim());
  },

  favouritePhrases() {
    return this.allPhrases().filter((p) => p.favourite);
  },

  phraseById(id) {
    return this.allPhrases().find((p) => p.id === id) ?? null;
  },

  isCourse(phraseID) {
    return COURSE_PHRASES.some((p) => p.id === phraseID);
  },

  isEdited(phraseID) {
    return Boolean(this.overrides[phraseID]);
  },

  toggleFavourite(phraseID) {
    const at = this.favourites.indexOf(phraseID);
    if (at === -1) this.favourites.push(phraseID);
    else this.favourites.splice(at, 1);
    this.saveFavourites();
    return at === -1;
  },

  /* Answers kept from a chat, and what you might hear back. Both are stored by
     phrase id and both return the new list rather than mutating anything,
     because a Mum phrase is a *decorated copy* — Xerra can mutate the object
     its queue is holding, and here that object is a copy `decorate()` made.
     So the caller assigns what comes back onto the copy it is holding (the
     card in `lesson.queue`, the phrase the sheet was opened with), which is
     the same fix in a different shape: repaint the card you are looking at,
     don't re-render underneath yourself. */
  keepNote(phraseID, { question, answer }) {
    if (!answer?.trim()) return null;
    const note = { id: uid(), question: question ?? "", answer, keptAt: new Date().toISOString() };
    this.notes[phraseID] = [...(this.notes[phraseID] ?? []), note];
    this.saveNotes();
    return note;
  },

  notesFor(phraseID) {
    return this.notes[phraseID] ?? [];
  },

  forgetNote(phraseID, noteID) {
    const kept = (this.notes[phraseID] ?? []).filter((note) => note.id !== noteID);
    // An empty list is a deleted key, the same way an empty override is.
    if (kept.length) this.notes[phraseID] = kept;
    else delete this.notes[phraseID];
    this.saveNotes();
    return kept;
  },

  setReplies(phraseID, replies) {
    const list = Array.isArray(replies) ? replies : [];
    if (list.length) this.replies[phraseID] = list;
    else delete this.replies[phraseID];
    this.saveReplies();
    return list;
  },

  /* A re-imagined keyword scene.

     Ported from Xerra, where it takes an id and mutates the phrase in the
     library. Here it takes the phrase *object* instead, because a course
     phrase is code: `updatePhrase` already knows how to write one as an
     override and a custom one in place, so the scene goes through it rather
     than through a store of its own. Mutating the object matters for the same
     reason it does over there — the lesson holds decorated copies in
     `lesson.queue`, so the card you re-imagined would otherwise carry on
     showing the scene it was rendered with.

     It writes both halves together because they are one mnemonic — a new scene
     hung off the old sound bridge is a riddle whose answer has moved. A blank
     `sounds` is allowed and clears it; a blank `picture` is refused, since that
     would leave the card with a bridge and nothing on the end of it. */
  setPicture(phrase, { sounds, picture }) {
    if (!phrase || !picture?.trim()) return null;
    phrase.sounds = sounds?.trim() || null;
    phrase.picture = picture.trim();
    this.updatePhrase(phrase);
    return phrase;
  },

  repliesFor(phraseID) {
    return this.replies[phraseID] ?? COURSE_PHRASES.find((p) => p.id === phraseID)?.replies ?? [];
  },

  addPhrase(phrase) {
    const saved = {
      id: uid(),
      language: COURSE_LANGUAGE,
      createdAt: new Date().toISOString(),
      text: "",
      translation: "",
      situation: null,
      usageNote: null,
      focusNote: null,
      sounds: null,
      picture: null,
      ...phrase,
    };
    this.customPhrases.push(saved);
    this.saveCustom();
    return saved;
  },

  /* One save path for both kinds of phrase. A custom one is rewritten in
     place; a course one becomes an override holding just the changed fields,
     so "reset" is a delete and an untouched phrase carries no storage at all. */
  updatePhrase(phrase) {
    if (this.isCourse(phrase.id)) {
      const original = COURSE_PHRASES.find((p) => p.id === phrase.id);
      const changed = {};
      for (const field of EDITABLE) {
        const value = phrase[field] ?? null;
        if (value !== (original[field] ?? null)) changed[field] = value;
      }
      if (Object.keys(changed).length) this.overrides[phrase.id] = changed;
      else delete this.overrides[phrase.id];
      this.saveOverrides();
      return;
    }

    const index = this.customPhrases.findIndex((p) => p.id === phrase.id);
    if (index === -1) return;
    // The star, the kept notes and the replies all live in their own stores
    // keyed by id, so `decorate()` hangs them on and this takes them back off
    // — writing them into the record would keep a stale second copy that
    // export and import would then carry around.
    const { favourite, notes, replies, ...record } = phrase;
    this.customPhrases[index] = record;
    this.saveCustom();
  },

  /** Drop an edit and go back to what content.js says. */
  resetPhrase(phraseID) {
    delete this.overrides[phraseID];
    this.saveOverrides();
  },

  /* All or nothing. The lists are saved first and the audio goes after them:
     the other way round, a full phone kept the card and lost its recordings.
     Returns whether it happened; a refused save is toasted by writeJSON. */
  async removePhrase(phraseID) {
    const fields = ["customPhrases", "attempts", "past", "favourites", "notes", "replies"];
    const before = Object.fromEntries(fields.map((field) => [field, this[field]]));
    const stored = storedStrings([KEYS.phrases, KEYS.attempts, KEYS.past, KEYS.favourites, KEYS.notes, KEYS.replies]);
    const without = (map) => Object.fromEntries(Object.entries(map).filter(([id]) => id !== phraseID));
    const doomed = this.attempts.filter((a) => a.phraseID === phraseID);
    this.attempts = this.attempts.filter((a) => a.phraseID !== phraseID);
    this.customPhrases = this.customPhrases.filter((p) => p.id !== phraseID);
    this.favourites = this.favourites.filter((id) => id !== phraseID);
    this.past = without(this.past);
    this.notes = without(this.notes);
    this.replies = without(this.replies);
    const saved =
      this.saveAttempts() && this.saveCustom() && this.savePast() && this.saveFavourites() && this.saveNotes() && this.saveReplies();
    if (!saved) {
      Object.assign(this, before);
      putBack(stored);
      return false;
    }
    for (const attempt of doomed) await audioStore.deleteRecording(attempt.id).catch(() => null);
    // The drawing of its picture goes with it, like the recordings do.
    await audioStore.deletePicture(phraseID).catch(() => null);
    return true;
  },

  /* The goes that have been let go, one short record per phrase:
       n        how many
       good     how many counted towards level two
       best     the best score among them; first, the earliest
       last     when the latest was made
       rung, missRun   the review ladder as far as the last finished day
       day, missed       the day it stops in, which a kept go may share
     Nothing else in the app reads an old go, so with this a card's level, its
     place in Review and its best score are what they were. */
  past: {},

  savePast() {
    return writeJSON(KEYS.past, this.past);
  },

  /* Every go used to be kept for good, words, sounds and recording, at about
     1 KB each in a store of about 5 MB: a few thousand goes in, the phone was
     full and nothing saved (v50, from Xerra's v190). Now the newest
     ATTEMPTS_KEEP of each phrase are kept. Everything said today stays until
     tomorrow as well: a score may still be on its way. The sound-by-sound
     detail goes after its day (`slimWord`).

     The shorter list is written before the summary, because on a full phone
     nothing fits until it has been. If either is refused, both go back.
     Returns whether it saved the attempts. The recordings are only listed here:
     whoever calls this starts `clearPurgedAudio` once the change is certain,
     which a restore is not until all of it has fitted. */
  prune(phraseIDs = null) {
    const today = localDay();
    const time = (a) => new Date(a.recordedAt).getTime() || 0;
    const fromToday = (a) => time(a) > 0 && localDay(new Date(time(a))) >= today;
    const byPhrase = new Map();
    for (const a of this.attempts) {
      if (phraseIDs && !phraseIDs.includes(a.phraseID)) continue;
      if (!byPhrase.has(a.phraseID)) byPhrase.set(a.phraseID, []);
      byPhrase.get(a.phraseID).push(a);
    }
    const past = { ...this.past };
    const gone = new Set();
    for (const [id, list] of byPhrase) {
      const old = list
        .sort((a, b) => time(b) - time(a))
        .filter((a, i) => i >= ATTEMPTS_KEEP && !fromToday(a))
        .reverse();
      if (!old.length) continue;
      past[id] = old.reduce(foldAttempt, past[id] ?? null);
      for (const a of old) gone.add(a);
    }
    let slimmed = false;
    const attempts = this.attempts
      .filter((a) => !gone.has(a))
      .map((a) => {
        if (fromToday(a) || !a.words?.some((word) => word.phonemes)) return a;
        slimmed = true;
        // A copy: the drill may still be showing this one.
        return { ...a, words: a.words.map(slimWord) };
      });
    if (!gone.size && !slimmed) return false;

    const before = { attempts: this.attempts, past: this.past };
    const stored = storedStrings([KEYS.attempts, KEYS.past]);
    this.attempts = attempts;
    this.past = past;
    if (!(this.saveAttempts() && (!gone.size || this.savePast()))) {
      Object.assign(this, before);
      putBack(stored);
      return false;
    }
    const audio = [...gone].map((a) => a.id).filter(Boolean);
    if (audio.length) writeJSON(KEYS.purgedAudio, [...readJSON(KEYS.purgedAudio, []), ...audio]);
    return true;
  },

  /* The recordings behind them. Listed on disk until they are gone, so one
     the app was closed on is finished at the next start. A go that is in the
     list again, from a backup, keeps its audio. */
  async clearPurgedAudio() {
    if (this.clearingAudio) return; // It reads the list again when it is done.
    this.clearingAudio = true;
    try {
      for (;;) {
        const listed = readJSON(KEYS.purgedAudio, []);
        if (!Array.isArray(listed) || !listed.length) return;
        const here = new Set(this.attempts.map((a) => a.id));
        await audioStore.deleteRecordings(listed.filter((id) => !here.has(id)));
        const done = new Set(listed);
        if (!writeJSON(KEYS.purgedAudio, readJSON(KEYS.purgedAudio, []).filter((id) => !done.has(id)))) return;
      }
    } catch {
      // Still listed; next time.
    } finally {
      this.clearingAudio = false;
    }
  },

  /* Recordings no go points at: one made when the phone was too full to save
     its go, or one whose go was missing from a restored backup. Nothing can
     show or play them, and `clearPurgedAudio` only knows the goes it let go.
     Looked for once, at start (v51).

     Its go may still come back, from a backup or from another tab, and
     deleting is for good. So a leftover is only noted, with the date, and
     deleted at a start LEFTOVER_DAYS later if it has had no go since. A
     history that is missing or can't be read says nothing about what is a
     leftover, so then nothing is noted or deleted. */
  async sweepRecordings() {
    try {
      const keys = await audioStore.recordingKeys();
      const stored = readJSON(KEYS.attempts, null);
      if (storageHealth.frozen || !Array.isArray(stored)) return;
      const known = new Set([...stored, ...this.attempts].map((a) => a?.id));
      const before = readJSON(KEYS.leftoverAudio, null) ?? {};
      const now = Date.now();
      const noted = {};
      const gone = [];
      for (const key of keys) {
        if (known.has(key)) continue;
        // Not a date, or one still to come (the clock was changed): start again.
        const since = Number.isFinite(before[key]) && before[key] <= now ? before[key] : now;
        if (now - since >= LEFTOVER_DAYS * 86400e3) gone.push(key);
        else noted[key] = since;
      }
      if (gone.length) await audioStore.deleteRecordings(gone);
      // Not `writeJSON`: a refusal here is nothing to tell anyone about.
      if (Object.keys(noted).length) localStorage.setItem(KEYS.leftoverAudio, JSON.stringify(noted));
      else localStorage.removeItem(KEYS.leftoverAudio);
    } catch {
      // Next time.
    }
  },

  attemptsFor(phraseID) {
    return this.attempts
      .filter((a) => a.phraseID === phraseID)
      .sort((a, b) => new Date(b.recordedAt) - new Date(a.recordedAt));
  },

  bestScore(phraseID) {
    const scores = this.attemptsFor(phraseID)
      .map(attemptScore)
      .concat(this.past[phraseID]?.best)
      .filter((s) => typeof s === "number");
    return scores.length ? Math.max(...scores) : null;
  },

  /* Attempts that counted. A scored attempt counts if it passed; an unscored
     one counts on its own, because with no Azure key there is no score to
     judge it by and a card would otherwise never leave level one. A go Azure
     heard nothing in was not said, so it never counts. */
  goodAttempts(phraseID) {
    return (this.past[phraseID]?.good ?? 0) + this.attemptsFor(phraseID).filter((a) => wasHeard(a) && !isMiss(a)).length;
  },

  /** True once the card should be drilled from memory instead of read aloud. */
  recallReady(phraseID) {
    return this.goodAttempts(phraseID) >= RECALL_AFTER;
  },

  /** Good goes still owed before the card turns into a memory question. */
  toRecall(phraseID) {
    return Math.max(0, RECALL_AFTER - this.goodAttempts(phraseID));
  },

  recordAttempt(attempt) {
    this.attempts.push(attempt);
    if (this.prune([attempt.phraseID])) this.clearPurgedAudio();
    else this.saveAttempts();
    // Said, so no longer put aside (it was, from the moment Review showed it).
    if (this.aside[attempt.phraseID]) {
      delete this.aside[attempt.phraseID];
      this.saveAside();
    }
  },

  // ---------------------------------------------------------------- review
  //
  /* Spaced repetition, from Xerra (its v131–v162), read off the attempts
     rather than stored — a stored verdict drifts from the history it was
     made from, and the attempts are already in the backup.

     The history is read a day at a time, oldest first, and climbs a ladder:
     every day the phrase was said well is a rung up (one day, two, four,
     eight, up to about two months), and a day with a miss in it (a go under
     75, the lesson banner's "understandable" line) is two rungs down —
     sixteen days back to four, not back to one. Days rather than goes: four
     good goes in one sitting are one act of remembering. A card missed on
     three days running is rested a week, because by then daily repetition
     is not what fixes it. A go with no score (no speech key, or scoring
     failed) counts as said: she did say it.

     A phrase never attempted has no review — it is new, and the path is
     where new cards are met. Nothing here demotes level two. */
  reviewOf(phraseID) {
    const attempts = this.attemptsFor(phraseID).filter(wasHeard).sort(
      (a, b) => new Date(a.recordedAt).getTime() - new Date(b.recordedAt).getTime()
    );
    const past = this.past[phraseID];
    if (!attempts.length && !past?.last) return null;
    /* One verdict per day: a day with any miss in it is a miss day. The goes
       already let go come first, their last day still open. */
    const daysMissed = new Map(past?.day ? [[past.day, past.missed]] : []);
    for (const attempt of attempts) {
      const day = localDay(new Date(attempt.recordedAt));
      daysMissed.set(day, (daysMissed.get(day) ?? false) || isMiss(attempt));
    }
    // The rung reached, 0 to REVIEW_DAYS.length, and miss days running.
    let ladder = { rung: past?.rung ?? 0, missRun: past?.missRun ?? 0 };
    for (const missed of daysMissed.values()) ladder = climb(ladder, missed);
    const { rung, missRun } = ladder;
    const resting = missRun >= REVIEW_REST_AFTER;
    const last = attempts.length ? new Date(attempts[attempts.length - 1].recordedAt).getTime() : past.last;
    const interval = resting ? REVIEW_REST_DAYS : REVIEW_DAYS[Math.max(rung, 1) - 1];
    /* Due from the start of a day, not to the minute: a card said at 18:40
       is due from midnight, so a cup of tea at 08:00 finds it. */
    const due = new Date(last);
    due.setHours(0, 0, 0, 0);
    due.setDate(due.getDate() + interval);
    return { last, rung, interval, resting, dueAt: due.getTime() };
  },

  /** Every drillable phrase whose review has come round, most overdue first. */
  due(now = Date.now()) {
    const today = localDay(new Date(now));
    return this.drillable()
      .filter((phrase) => !this.isAside(phrase.id, today))
      .map((phrase) => ({ phrase, review: this.reviewOf(phrase.id) }))
      .filter(({ review }) => review && review.dueAt <= now)
      .sort((a, b) => a.review.dueAt - b.review.dueAt || a.review.last - b.review.last)
      .map(({ phrase }) => phrase);
  },

  /* What a Review session drills: the most overdue cards, topped up to `cap`
     when fewer are due — first with cards she has met that are not due yet
     (soonest first, none said today), then with the next cards on her path
     she hasn't said yet, in course order (El pasado left out: it is off the
     path). Xerra's top-up came from *"I'm sooooo bored of these 10
     phrases"*; Mum's is in path order because she is a beginner, and the
     next new card is the one she was going to meet anyway. Cards put aside
     are left out of all three. The caller shuffles. */
  reviewSession(cap, now = Date.now()) {
    if (cap <= 0) return [];
    const today = localDay(new Date(now));
    const session = this.due(now).slice(0, cap);
    if (session.length >= cap) return session;
    const midnight = new Date(now);
    midnight.setHours(0, 0, 0, 0);
    const taken = new Set(session.map((p) => p.id));
    const open = this.drillable().filter((p) => !taken.has(p.id) && !this.isAside(p.id, today));
    const met = open
      .map((phrase) => ({ phrase, review: this.reviewOf(phrase.id) }))
      .filter(({ review }) => review && review.last < midnight.getTime())
      .sort((a, b) => a.review.dueAt - b.review.dueAt)
      .map(({ phrase }) => phrase);
    const fresh = open.filter((p) => this.attemptsFor(p.id).every(attemptScoringFailed) && !this.past[p.id]?.last && !String(p.lessonId ?? "").startsWith("pasado"));
    return [...session, ...met, ...fresh].slice(0, cap);
  },

  /* Put aside: phrase id -> the local day it may come back (YYYY-MM-DD). A
     card skipped in Review goes away three days, so the next session is not
     the same ten again; saying it takes it back out (`recordAttempt`).
     Stored, because it is a thing she did rather than something read off
     the attempts; in the backup as `reviewAside`. */
  aside: {},

  loadAside(data) {
    const today = localDay();
    this.aside = {};
    for (const [id, day] of Object.entries(data && typeof data === "object" && !Array.isArray(data) ? data : {})) {
      if (typeof day === "string" && day > today) this.aside[id] = day;
    }
  },

  saveAside() {
    writeJSON(KEYS.reviewAside, this.aside);
  },

  isAside(phraseID, today = localDay()) {
    const day = this.aside[phraseID];
    return Boolean(day && day > today);
  },

  /** Has this card had a go today? One that has is not put aside when it is
      shown again: its own result already says when it is due. */
  saidToday(phraseID, now = Date.now()) {
    const today = localDay(new Date(now));
    return this.attempts.some(
      (a) => a.phraseID === phraseID && !attemptScoringFailed(a) && localDay(new Date(a.recordedAt)) === today
    );
  },

  setAside(phraseIDs, days = REVIEW_ASIDE_DAYS) {
    const until = dayPlus(localDay(), days);
    for (const id of phraseIDs) this.aside[id] = until;
    this.saveAside();
  },

  /* The cards done in Review today: said in a Review session (the attempt
     carries `review: true`) or skipped there (put aside today). "Done" is
     these reaching REVIEW_CAP, so the strip can say the day's review is
     finished instead of offering ten more — Xerra's report: *"I do my 10 for
     the day and it simply tells me I have 10 more and 80 waiting."* */
  reviewedToday(now = Date.now()) {
    const today = localDay(new Date(now));
    const asideToday = dayPlus(today, REVIEW_ASIDE_DAYS);
    const done = new Set();
    for (const a of this.attempts) {
      // A go Azure heard nothing in was not said, so it is not one of the ten.
      if (a.review && !attemptScoringFailed(a) && localDay(new Date(a.recordedAt)) === today) done.add(a.phraseID);
    }
    for (const [id, day] of Object.entries(this.aside)) if (day === asideToday) done.add(id);
    return done.size;
  },

  updateAttempt(attempt) {
    const index = this.attempts.findIndex((a) => a.id === attempt.id);
    if (index === -1) return;
    this.attempts[index] = attempt;
    this.saveAttempts();
  },

  async removeAttempt(attemptID) {
    // The list first, the audio after, as in `removePhrase`.
    const before = this.attempts;
    this.attempts = this.attempts.filter((a) => a.id !== attemptID);
    if (!this.saveAttempts()) {
      this.attempts = before;
      return;
    }
    await audioStore.deleteRecording(attemptID).catch(() => null);
  },

  exportJSON() {
    return JSON.stringify(
      {
        // Which app wrote it, so a sister app's file is refused (Codex's review).
        app: BACKUP_APP,
        format: BACKUP_FORMAT,
        exportedAt: new Date().toISOString(),
        customPhrases: this.customPhrases,
        attempts: this.attempts,
        // The goes older than the newest five of each phrase, summed up.
        past: this.past,
        favourites: this.favourites,
        overrides: this.overrides,
        notes: this.notes,
        replies: this.replies,
        progress: { lessons: progress.lessons, streak: progress.streak },
        // Not a phrase and not an attempt, but it is what the Sobre mí cards
        // were made out of: restore a backup without it and the assistant
        // starts the life story over, asking what it has already been told.
        aboutMe: aboutMe.turns,
        // Match's tallies: pairs, rounds, clean rounds and the best times.
        match: matchTally.data(),
        // Build's tallies: sentences built, rounds, clean rounds.
        build: buildTally.data(),
        // Review's put-aside cards (v45): skipped, back in three days.
        reviewAside: this.aside,
      },
      null,
      2
    );
  },

  /** Read a backup without touching anything: the parsed file, or a thrown
      reason. Settings shows its counts before `importJSON` commits it. */
  parseBackup(text) {
    let parsed;
    try {
      parsed = JSON.parse(text);
    } catch {
      throw new Error("That file isn't JSON.");
    }
    const problem = backupProblem(parsed);
    if (problem) throw new Error(problem);
    return parsed;
  },

  /* All or nothing (from Xerra's v181–v182). Every `mumolingo.*` key is copied
     first; if any write fails part way — a full phone, mostly — every
     `mumolingo.*` key is cleared (a key the import created can hold the room
     the old data needs), the copy goes back and is read back, and
     RestoreFailed is thrown; Settings then reloads so memory matches disk. */
  importJSON(text) {
    const parsed = typeof text === "string" ? this.parseBackup(text) : text;
    const mine = () => {
      const keys = [];
      for (let i = 0; i < localStorage.length; i++) {
        const key = localStorage.key(i);
        if (key?.startsWith("mumolingo.")) keys.push(key);
      }
      return keys;
    };
    const snapshot = Object.fromEntries(mine().map((key) => [key, localStorage.getItem(key)]));
    const failuresBefore = storageHealth.failures;
    try {
      this.applyBackup(parsed);
    } catch (error) {
      storageHealth.failures += 1;
      storageHealth.lastError = error;
    }
    if (storageHealth.failures === failuresBefore) {
      this.clearPurgedAudio();
      return;
    }
    storageHealth.frozen = true;
    for (const key of mine()) localStorage.removeItem(key);
    const lost = putBack(snapshot).map((key) => key.replace("mumolingo.", ""));
    if (lost.length) {
      throw new RestoreFailed(`The phone ran out of room part way, and ${lost.join(", ")} could not be put back.`);
    }
    throw new RestoreFailed("The phone ran out of room part way, so nothing was changed.");
  },

  applyBackup(parsed) {
    /* The old history goes before anything is written: on a full phone nothing
       fits beside it. `importJSON` has the copy that puts it back. */
    localStorage.removeItem(KEYS.attempts);
    this.customPhrases = Array.isArray(parsed.customPhrases) ? parsed.customPhrases : [];
    this.attempts = Array.isArray(parsed.attempts) ? parsed.attempts : [];
    // Older backups predate stars and edits; absent is empty, not an error.
    this.favourites = Array.isArray(parsed.favourites) ? parsed.favourites : [];
    this.overrides = parsed.overrides && typeof parsed.overrides === "object" ? parsed.overrides : {};
    this.notes = parsed.notes && typeof parsed.notes === "object" ? parsed.notes : {};
    this.replies = parsed.replies && typeof parsed.replies === "object" ? parsed.replies : {};
    // Absent in a backup taken before older goes were folded up: they are all there.
    this.past = cleanPast(parsed.past);
    this.saveCustom();
    // A long history is shortened before it is written: it must fit too.
    this.savePast();
    if (!this.prune()) this.saveAttempts();
    this.saveFavourites();
    this.saveOverrides();
    this.saveNotes();
    this.saveReplies();
    aboutMe.replace(Array.isArray(parsed.aboutMe) ? parsed.aboutMe : []);
    // Backups from before Match have no tallies; keep what is here then.
    if (parsed.match && typeof parsed.match === "object") matchTally.replace(parsed.match);
    if (parsed.build && typeof parsed.build === "object") buildTally.replace(parsed.build);
    this.loadAside(parsed.reviewAside);
    this.saveAside();
    if (parsed.progress) {
      progress.lessons = parsed.progress.lessons ?? {};
      progress.streak = parsed.progress.streak ?? { count: 0, lastDay: null };
      progress.save();
    }
  },
};

// ---------------------------------------------------------------- about me
//
/* The English conversation the Sobre mí cards are written from: the
   assistant's questions and Mum's answers, in the order they happened.
 
   Persisted, unlike the card chat panel's history, and that is the whole
   difference between the two. A card chat is a study aside that dies with the
   panel. This one is the material the cards are built from, so it has to
   survive finishing a lesson and coming back, a reload and the weekly
   reinstall — and it is what stops the assistant asking about her job twice.
 
   Kept whole here and trimmed only when sent, so a conversation that ran for
   months still reads back in full on the page. */

export const aboutMe = {
  turns: [],

  load() {
    const stored = readJSON(KEYS.aboutMe, null);
    this.turns = Array.isArray(stored?.turns) ? stored.turns : [];
  },

  save() {
    writeJSON(KEYS.aboutMe, { turns: this.turns });
  },

  add(role, text) {
    const turn = { role: role === "assistant" ? "assistant" : "learner", text: String(text ?? "").trim() };
    if (!turn.text) return null;
    this.turns.push(turn);
    this.save();
    return turn;
  },

  replace(turns) {
    this.turns = turns
      .filter((turn) => turn && typeof turn === "object" && typeof turn.text === "string")
      .map((turn) => ({ role: turn.role === "assistant" ? "assistant" : "learner", text: turn.text }));
    this.save();
  },

  clear() {
    this.turns = [];
    this.save();
  },

  /** Has Mum actually said anything, as opposed to just been asked? */
  get answered() {
    return this.turns.some((turn) => turn.role === "learner");
  },
};

// -------------------------------------------------------------------- match
//
/* Match's lifetime tallies, to be beaten rather than won: pairs matched,
   rounds, clean rounds, and the best clean time for each kind of round
   (`bests`, keyed "read-6", "listen-10"…), since a ten-pair listening round
   is no race against a six-pair read one. Deb-o-lingo keeps the same numbers
   inside her prizes; this app has no prizes, so they stand alone, as in
   Xerra's `matchTally`. A round writes no attempt — see match.js. */

export const matchTally = {
  total: 0,
  rounds: 0,
  perfect: 0,
  bests: {},

  load() {
    this.replace(readJSON(KEYS.match, {}), false);
  },

  data() {
    return { total: this.total, rounds: this.rounds, perfect: this.perfect, bests: this.bests };
  },

  save() {
    writeJSON(KEYS.match, this.data());
  },

  replace(data, save = true) {
    const d = data && typeof data === "object" ? data : {};
    this.total = Number(d.total) || 0;
    this.rounds = Number(d.rounds) || 0;
    this.perfect = Number(d.perfect) || 0;
    this.bests = Object.fromEntries(
      Object.entries(d.bests && typeof d.bests === "object" ? d.bests : {}).filter(([, v]) => typeof v === "number")
    );
    if (save) this.save();
  },

  /** One pair matched. */
  recordPair() {
    this.total += 1;
    this.save();
  },

  /** A round finished: how clean it was and how long it took. */
  recordRound({ misses, seconds, mode }) {
    this.rounds += 1;
    if (!misses) {
      this.perfect += 1;
      if (this.bests[mode] == null || seconds < this.bests[mode]) this.bests[mode] = seconds;
    }
    this.save();
  },

  /** The best clean time for one kind of round, or null. */
  bestFor(mode) {
    return this.bests[mode] ?? null;
  },
};

/* Build's lifetime numbers: sentences built (not shown), rounds, clean
   rounds. Deb-o-lingo keeps them inside her prizes (`awards.build`); this
   app has no prizes, so they stand alone, like `matchTally`. A built
   sentence writes no attempt — see build.js. */

export const buildTally = {
  total: 0,
  rounds: 0,
  perfect: 0,

  load() {
    this.replace(readJSON(KEYS.build, {}), false);
  },

  data() {
    return { total: this.total, rounds: this.rounds, perfect: this.perfect };
  },

  save() {
    writeJSON(KEYS.build, this.data());
  },

  replace(data, save = true) {
    const d = data && typeof data === "object" ? data : {};
    this.total = Number(d.total) || 0;
    this.rounds = Number(d.rounds) || 0;
    this.perfect = Number(d.perfect) || 0;
    if (save) this.save();
  },

  /** One sentence built without being shown. */
  recordBuilt() {
    this.total += 1;
    this.save();
  },

  /** A round finished. */
  recordBuildRound({ misses }) {
    this.rounds += 1;
    if (!misses) this.perfect += 1;
    this.save();
  },
};

// ----------------------------------------------------------------- progress
//
// Which lessons are done, and the daily streak. A lesson counts as completed
// the moment its last phrase is passed; repeating a lesson keeps the best
// average score. The streak counts consecutive local days with at least one
// completed lesson.

export const progress = {
  lessons: {},
  streak: { count: 0, lastDay: null },

  load() {
    const stored = readJSON(KEYS.progress, {});
    this.lessons = stored.lessons ?? {};
    this.streak = stored.streak ?? { count: 0, lastDay: null };
  },

  save() {
    writeJSON(KEYS.progress, { lessons: this.lessons, streak: this.streak });
  },

  isDone(lessonId) {
    return Boolean(this.lessons[lessonId]);
  },

  /**
   * Record a finished lesson. Returns { streakGrew } so the completion
   * screen knows whether to celebrate the flame.
   */
  /* The day counts: the flame grows once a day, whatever lit it — a lesson
     or, since v45, the day's review. Returns whether it grew. */
  markDay() {
    const today = localDay();
    const yesterday = localDay(new Date(Date.now() - 86400000));
    if (this.streak.lastDay === today) return false;
    this.streak.count = this.streak.lastDay === yesterday ? this.streak.count + 1 : 1;
    this.streak.lastDay = today;
    this.save();
    return true;
  },

  completeLesson(lessonId, averageScore) {
    const entry = this.lessons[lessonId] ?? { completedAt: null, best: null, times: 0 };
    entry.completedAt = new Date().toISOString();
    entry.times += 1;
    if (averageScore != null && (entry.best == null || averageScore > entry.best)) {
      entry.best = Math.round(averageScore);
    }
    this.lessons[lessonId] = entry;

    const today = localDay();
    const yesterday = localDay(new Date(Date.now() - 86400000));
    let streakGrew = false;
    if (this.streak.lastDay !== today) {
      this.streak.count = this.streak.lastDay === yesterday ? this.streak.count + 1 : 1;
      this.streak.lastDay = today;
      streakGrew = true;
    }

    this.save();
    return { streakGrew };
  },

  /** The live streak — zero if the chain is already broken. */
  currentStreak() {
    const today = localDay();
    const yesterday = localDay(new Date(Date.now() - 86400000));
    if (this.streak.lastDay === today || this.streak.lastDay === yesterday) {
      return this.streak.count;
    }
    return 0;
  },

  /** True if today's lesson is still owed — drives the home-screen nudge. */
  owedToday() {
    return this.streak.lastDay !== localDay();
  },
};

// ----------------------------------------------------------------- settings

const DEFAULT_SETTINGS = {
  azureKey: "",
  azureRegion: "northeurope",
  azureVoice: "es-ES-ElviraNeural",
  /* A voice per phrase instead of one for everything, picked off the
     phrase's own text so a card always sounds like itself (and its clip is
     cached once) — see `voiceFor`. On by default, as in Xerra: one voice
     heard every day stops being a voice you listen to. */
  mixVoices: true,
  assistantEndpoint: "",
  assistantPasscode: "",
  slowRate: 0.65,
  showTranslationUpFront: true,
  recallMode: true,
  /* The dot-or-line gate on the El pasado lessons. The Past tile was taken
     out at v38 and the switch with it, so this is never on: see `load`. */
  aspectGate: false,
  // Setup (setup.js): what the last check found, so the home banner can say
  // how far through the three steps she is without re-testing on every render.
  setupSkipHome: false,
  setupVoiceOk: false,
  setupBuilderOk: false,
  setupElevenOk: false,
  setupMicOk: false,
  // Match: how many pairs a round, and whether the Spanish is read or only
  // heard. See `startMatch`.
  matchPairs: 6,
  /* Listen by default since the owner asked for it: the Spanish cards are
     speakers until matched, so a round is ear training rather than reading. */
  matchListen: true,
};

export const settings = {
  ...DEFAULT_SETTINGS,

  load() {
    const saved = readJSON(KEYS.settings, {});
    Object.assign(this, DEFAULT_SETTINGS, saved);
    /* Match's default became Listen. A phone that had already saved Read
       (every phone, since save() writes the defaults too) is moved to Listen
       once; `matchListenSet` records that, so choosing Read afterwards sticks. */
    if (!saved.matchListenSet) {
      this.matchListen = true;
      this.matchListenSet = true;
    }
    /* Every phone saved aspectGate: true before v38. With The Past gone and
       no switch to turn it off, an El pasado card opened from All Phrases
       would still ask for a shape, so the saved value is not honoured. */
    this.aspectGate = false;
    // A saved voice that's no longer offered (the retired es-MX experiments)
    // falls back to the default rather than lingering invisibly.
    if (!VOICES.some((v) => v.id === this.azureVoice)) {
      this.azureVoice = DEFAULT_SETTINGS.azureVoice;
    }
  },

  save() {
    const { load, save, hasAzure, hasAssistant, ...data } = this;
    writeJSON(KEYS.settings, data);
  },

  get hasAzure() {
    return Boolean(this.azureKey?.trim() && this.azureRegion?.trim());
  },

  get hasAssistant() {
    return Boolean(this.assistantEndpoint?.trim() && this.assistantPasscode?.trim());
  },
};

// Course voices — Castilian only, to match the focusNotes (Spain 'th',
// soft d's, vosotros-free politeness). If Mum's target ever shifts to Latin
// American Spanish, the content needs rewriting first; add voices then.
export const VOICES = [
  { id: "es-ES-ElviraNeural", name: "Elvira", detail: "Spain · Female" },
  { id: "es-ES-AlvaroNeural", name: "Álvaro", detail: "Spain · Male" },
  ...ELEVEN_VOICES(),
];

/* ElevenLabs voices, spoken by the shared Worker's /speak and charged to the
   family's own key there (`account: "family"`, in card-assistant.js). `say:`
   is the prefix Xerra uses for the same thing. Each names the Azure voice of
   its own gender that speaks instead whenever ElevenLabs can't — no family
   key, quota spent, no signal to the Worker — so a lesson never goes quiet.
   Chosen by ear from ElevenLabs' library; Spanish from Spain, like the two
   above. The defaults stay Azure's. */
function ELEVEN_VOICES() {
  const female = { detail: "Spain · Female · ElevenLabs", fallback: "es-ES-ElviraNeural" };
  const male = { detail: "Spain · Male · ElevenLabs", fallback: "es-ES-AlvaroNeural" };
  return [
    { id: "say:monserrat", name: "Monserrat", ...female },
    { id: "say:alfonso", name: "Alfonso", ...male },
    { id: "say:borja", name: "Borja", ...male },
    { id: "say:amparo", name: "Amparo", ...female },
    { id: "say:immaculada", name: "Immaculada", ...female },
  ];
}

/* The Azure voice that speaks when the chosen one can't: itself, if it is
   Azure's, or the one an ElevenLabs voice names. */
export function azureVoiceFor(id) {
  const voice = VOICES.find((v) => v.id === id);
  return voice?.fallback ?? (voice ? voice.id : DEFAULT_SETTINGS.azureVoice);
}

/* The voice that says this phrase: the chosen one, or with the mix on, one
   of all seven picked by the phrase's text — the same one every time, so a
   card always sounds like itself and is synthesised (and paid for) once.
   From Xerra's `voiceFor`. */
export function voiceFor(phrase = {}, from = settings) {
  if (!from.mixVoices || !VOICES.length) return from.azureVoice;
  return VOICES[voiceHash(phrase.text || "") % VOICES.length].id;
}

/* FNV-1a over the text. Any stable hash would do; what matters is that it is
   stable, or the cache misses. */
function voiceHash(text) {
  let h = 2166136261;
  for (let i = 0; i < text.length; i += 1) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function isElevenVoice(id = "") {
  return String(id).startsWith("say:");
}
