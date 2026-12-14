import {
  DictionaryEntry,
  Difficulty,
  FunnyTitle,
  GameMode,
  QuizOption,
  QuizQuestion,
} from '../types';

export const POS_LABELS: Record<string, string> = {
  m: 'podstatné meno (m.)',
  ž: 'podstatné meno (ž.)',
  s: 'podstatné meno (s.)',
  nd: 'sloveso (nedok.)',
  dk: 'sloveso (dok.)',
  'príd.': 'prídavné meno',
  'prísl.': 'príslovka',
  'čast.': 'častica',
  'cit.': 'citoslovce',
  'pomn.': 'pomnožné podst. meno',
  'zám.': 'zámeno',
  'neskl.': 'nesklonné slovo',
  'čísl.': 'číslovka',
};

const SLOVAK_LETTERS = 'a-záčďéíĺľňóôŕšťúýžA-ZÁČĎÉÍĹĽŇÓÔŔŠŤÚÝŽ';

function escapeRegExp(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Tries to mask the target headword (or its inflected form) inside an example sentence.
 * Returns null if no clean match is found.
 */
export function maskWordInExample(wordField: string, example: string): string | null {
  if (!example || example.length < 8) return null;

  const variants = wordField
    .split(',')
    .map((w) => w.trim().split(/\s+/)[0])
    .filter((w) => w.length >= 3);

  for (const variant of variants) {
    // 1. Exact word match
    const exactRegex = new RegExp(
      `(?<![${SLOVAK_LETTERS}])${escapeRegExp(variant)}(?![${SLOVAK_LETTERS}])`,
      'i'
    );
    if (exactRegex.test(example)) {
      return example.replace(exactRegex, '_____');
    }

    // 2. Inflected stem match for longer words (e.g. 'akuratni' -> 'akuratna')
    if (variant.length >= 5) {
      const stem = variant.slice(0, variant.length - 1);
      const stemRegex = new RegExp(
        `(?<![${SLOVAK_LETTERS}])${escapeRegExp(stem)}[${SLOVAK_LETTERS}]{0,4}(?![${SLOVAK_LETTERS}])`,
        'i'
      );
      if (stemRegex.test(example)) {
        return example.replace(stemRegex, '_____');
      }
    }
  }

  return null;
}

export function shuffleArray<T>(items: T[]): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

export interface DictionaryIndex {
  all: DictionaryEntry[];
  commonPool: DictionaryEntry[];
  expertPool: DictionaryEntry[];
  commonFillPool: { entry: DictionaryEntry; maskedSentence: string }[];
  expertFillPool: { entry: DictionaryEntry; maskedSentence: string }[];
  byPos: Record<string, DictionaryEntry[]>;
}

const TECHNICAL_MEANING_PREFIX =
  /^(?:bot\.|zool\.|anat\.|mur\.|tes\.|obuv\.|práv\.|voj\.|ban\.|poľnohosp\.|kuch\.|hud\.|náb\.)\s+/i;

export function normalizeForSearch(text: string): string {
  return text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}

export function buildDictionaryIndex(entries: DictionaryEntry[]): DictionaryIndex {
  const byPos: Record<string, DictionaryEntry[]> = {};

  for (const entry of entries) {
    if (!byPos[entry.pos]) {
      byPos[entry.pos] = [];
    }
    byPos[entry.pos].push(entry);
  }

  // Only include entries whose POS has at least 3 entries for A/B/C distractor generation
  // and whose meaning isn't identical to the dialect word.
  const expertPool = entries.filter((entry) => {
    const samePosCount = byPos[entry.pos]?.length ?? 0;
    const cleanWord = entry.word.toLowerCase().trim();
    const cleanMeaning = entry.meaning.toLowerCase().trim();
    return (
      samePosCount >= 3 &&
      cleanWord !== cleanMeaning &&
      entry.meaning.length >= 2 &&
      entry.meaning.length <= 120
    );
  });

  // Bežný režim: živé slová s ukážkovou vetou, bez úzko odborných termínov
  const commonPool = expertPool.filter(
    (entry) => entry.example.length > 0 && !TECHNICAL_MEANING_PREFIX.test(entry.meaning)
  );

  const expertFillPool: { entry: DictionaryEntry; maskedSentence: string }[] = [];
  const commonFillPool: { entry: DictionaryEntry; maskedSentence: string }[] = [];

  for (const entry of expertPool) {
    if (!entry.example) continue;
    const masked = maskWordInExample(entry.word, entry.example);
    if (masked) {
      const item = { entry, maskedSentence: masked };
      expertFillPool.push(item);
      if (!TECHNICAL_MEANING_PREFIX.test(entry.meaning)) {
        commonFillPool.push(item);
      }
    }
  }

  return {
    all: entries,
    commonPool,
    expertPool,
    commonFillPool,
    expertFillPool,
    byPos,
  };
}

export function generateQuestion(
  index: DictionaryIndex,
  mode: GameMode,
  usedWords: Set<string>,
  difficulty: Difficulty = 'common'
): QuizQuestion | null {
  if (mode === 'fill') {
    const activeFillPool =
      difficulty === 'common' && index.commonFillPool.length >= 10
        ? index.commonFillPool
        : index.expertFillPool;
    const candidates = activeFillPool.filter((item) => !usedWords.has(item.entry.word));
    const source = candidates.length > 0 ? candidates : activeFillPool;
    if (source.length === 0) return null;

    const chosen = source[Math.floor(Math.random() * source.length)];
    usedWords.add(chosen.entry.word);

    const posCandidates = shuffleArray(
      (index.byPos[chosen.entry.pos] ?? []).filter(
        (e) =>
          e.word.toLowerCase() !== chosen.entry.word.toLowerCase() &&
          e.meaning.toLowerCase() !== chosen.entry.meaning.toLowerCase()
      )
    );

    const distractors: string[] = [];
    for (const cand of posCandidates) {
      if (!distractors.includes(cand.word)) {
        distractors.push(cand.word);
      }
      if (distractors.length === 2) break;
    }

    if (distractors.length < 2) return null;

    const options: QuizOption[] = shuffleArray([
      { label: chosen.entry.word, isCorrect: true },
      { label: distractors[0], isCorrect: false },
      { label: distractors[1], isCorrect: false },
    ]);

    return {
      entry: chosen.entry,
      prompt: chosen.maskedSentence,
      maskedSentence: chosen.maskedSentence,
      options,
      posLabel: POS_LABELS[chosen.entry.pos] ?? chosen.entry.pos,
    };
  }

  // Sprint or Marathon: translate Šariš word -> standard Slovak meaning
  const activePool =
    difficulty === 'common' && index.commonPool.length >= 10
      ? index.commonPool
      : index.expertPool;
  const candidates = activePool.filter((e) => !usedWords.has(e.word));
  const source = candidates.length > 0 ? candidates : activePool;
  if (source.length === 0) return null;

  const chosen = source[Math.floor(Math.random() * source.length)];
  usedWords.add(chosen.word);

  const posCandidates = shuffleArray(
    (index.byPos[chosen.pos] ?? []).filter(
      (e) =>
        e.word.toLowerCase() !== chosen.word.toLowerCase() &&
        e.meaning.toLowerCase() !== chosen.meaning.toLowerCase()
    )
  );

  const distractors: string[] = [];
  for (const cand of posCandidates) {
    if (!distractors.includes(cand.meaning)) {
      distractors.push(cand.meaning);
    }
    if (distractors.length === 2) break;
  }

  if (distractors.length < 2) return null;

  const options: QuizOption[] = shuffleArray([
    { label: chosen.meaning, isCorrect: true },
    { label: distractors[0], isCorrect: false },
    { label: distractors[1], isCorrect: false },
  ]);

  return {
    entry: chosen,
    prompt: chosen.word,
    options,
    posLabel: POS_LABELS[chosen.pos] ?? chosen.pos,
  };
}

export function getFunnyTitle(score: number, totalAnswered: number, mode: GameMode): FunnyTitle {
  if (mode === 'marathon') {
    if (score >= 15) {
      return {
        badge: '🏆',
        title: 'Šarišský cár z Prešova',
        subtitle: 'Ani sám profesor Buffa by ťa nezaskočil. Máš šarištinu v krvi!',
      };
    }
    if (score >= 8) {
      return {
        badge: '🎻',
        title: 'Pravý Šarišan z podhradia',
        subtitle: 'Východ ti koluje v žilách, len sem-tam ešte pokukáš po slovníku.',
      };
    }
    if (score >= 4) {
      return {
        badge: '🥟',
        title: 'Šarišský učeň na vandrovke',
        subtitle: 'Niečo už pochytíš, ale na svadbe v Kapušanoch by sa ti ešte zišiel prekladateľ.',
      };
    }
    return {
      badge: '🧭',
      title: 'Cezpoľný turista v Šariši',
      subtitle: 'Šariština je pre teba zatiaľ milá exotika. Daj si ešte jedno kolo!',
    };
  }

  const ratio = totalAnswered > 0 ? score / totalAnswered : 0;
  if (ratio >= 0.9) {
    return {
      badge: '👑',
      title: 'Šarišský veľmajster',
      subtitle: 'Toto bola čistá poézia! V Bardejove aj Sabinove by ti hneď naliali.',
    };
  }
  if (ratio >= 0.7) {
    return {
      badge: '🌾',
      title: 'Znalec šarišskej besedy',
      subtitle: 'Veľmi slušný výkon! Pár archaizmov ťa potrápilo, ale základ máš pevný.',
    };
  }
  if (ratio >= 0.4) {
    return {
      badge: '🥾',
      title: 'Pútnik cez Čergov',
      subtitle: 'Polovicu už rozlúštiš z kontextu, zvyšok chce len trochu cviku.',
    };
  }
  return {
    badge: '📖',
    title: 'Novic v šarišskej škole',
    subtitle: 'Nevadí! Každé nové slovíčko sa počíta — skús si ďalší šprint.',
  };
}

export function buildShareText(
  mode: GameMode,
  score: number,
  totalAnswered: number,
  title: FunnyTitle
): string {
  const modeName =
    mode === 'sprint'
      ? 'Rýchly šprint'
      : mode === 'marathon'
        ? 'Maratón na 3 životy'
        : 'Doplň slovo do vety';

  const scoreLine =
    mode === 'marathon' ? `Skóre: ${score} správnych odpovedí` : `Skóre: ${score}/${totalAnswered}`;

  return [
    `${title.badge} Šarišský kvíz (${modeName})`,
    scoreLine,
    `Môj titul: ${title.title}`,
    `Vyskúšaj si aj ty kvíz od OZ Agregát!`,
  ].join('\n');
}
