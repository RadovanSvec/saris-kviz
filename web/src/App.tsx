import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Award,
  BookOpen,
  Check,
  Copy,
  ExternalLink,
  Flame,
  Heart,
  HelpCircle,
  Instagram,
  Mail,
  RotateCcw,
  Search,
  Send,
  Share2,
  Sparkles,
  X,
  Zap,
} from 'lucide-react';
import { DictionaryEntry, Difficulty, GameMode, QuizQuestion } from './types';
import {
  buildDictionaryIndex,
  buildShareText,
  generateQuestion,
  getFunnyTitle,
  normalizeForSearch,
  POS_LABELS,
} from './utils/quiz';
import { generateShareCardFile } from './utils/shareCard';

const MARATHON_BEST_KEY = 'oz_agregat_saris_marathon_best';
const OZ_AGREGAT_FB_URL = 'https://www.facebook.com/OZagregat';
const REPORT_EMAIL = 'radovan.svec@gmail.com';
const FORMSUBMIT_TARGET = '4dac58680b8eaff23e23573c18f18698';
const SPRINT_LENGTH = 10;
const FILL_LENGTH = 10;
const INITIAL_LIVES = 3;
const OPTION_LETTERS = ['A', 'B', 'C'] as const;
const REPORT_REASONS = [
  'Zlý spisovný preklad',
  'Preklep v šarišskom slove',
  'Chybná ukážková veta',
  'Iný problém',
] as const;

type Screen = 'home' | 'dictionary' | 'quiz' | 'result';

const SEARCH_POS_FILTERS = [
  { id: 'all', label: 'Všetko' },
  { id: 'm', label: 'Podst. (m.)' },
  { id: 'ž', label: 'Podst. (ž.)' },
  { id: 's', label: 'Podst. (s.)' },
  { id: 'nd', label: 'Slovesá (nd)' },
  { id: 'dk', label: 'Slovesá (dk)' },
  { id: 'príd.', label: 'Príd. mená' },
  { id: 'prísl.', label: 'Príslovky' },
] as const;

export default function App() {
  const [entries, setEntries] = useState<DictionaryEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [screen, setScreen] = useState<Screen>('home');
  const [mode, setMode] = useState<GameMode>('sprint');
  const [difficulty, setDifficulty] = useState<Difficulty>('common');

  const [searchQuery, setSearchQuery] = useState('');
  const [searchPos, setSearchPos] = useState<string>('all');

  const [question, setQuestion] = useState<QuizQuestion | null>(null);
  const [usedWords, setUsedWords] = useState<Set<string>>(() => new Set());
  const [selectedIdx, setSelectedIdx] = useState<number | null>(null);

  const [score, setScore] = useState(0);
  const [questionNum, setQuestionNum] = useState(1);
  const [lives, setLives] = useState(INITIAL_LIVES);

  const [marathonBest, setMarathonBest] = useState<number>(() => {
    try {
      const saved = localStorage.getItem(MARATHON_BEST_KEY);
      return saved ? parseInt(saved, 10) || 0 : 0;
    } catch {
      return 0;
    }
  });
  const [isNewRecord, setIsNewRecord] = useState(false);
  const [copied, setCopied] = useState(false);
  const [igCopied, setIgCopied] = useState(false);

  const [reportOpen, setReportOpen] = useState(false);
  const [reportEntry, setReportEntry] = useState<DictionaryEntry | null>(null);
  const [reportReason, setReportReason] = useState<string>(REPORT_REASONS[0]);
  const [reportNote, setReportNote] = useState('');
  const [reportSending, setReportSending] = useState(false);
  const [reportSent, setReportSent] = useState(false);
  const [reportError, setReportError] = useState<string | null>(null);

  useEffect(() => {
    fetch(`${import.meta.env.BASE_URL}dictionary.json`)
      .then((res) => {
        if (!res.ok) throw new Error('Nepodarilo sa načítať slovník.');
        return res.json();
      })
      .then((data: DictionaryEntry[]) => {
        setEntries(data);
        setLoading(false);
      })
      .catch((err: unknown) => {
        setError(err instanceof Error ? err.message : 'Chyba načítania dát.');
        setLoading(false);
      });
  }, []);

  const dictIndex = useMemo(() => buildDictionaryIndex(entries), [entries]);

  const searchResults = useMemo(() => {
    const q = normalizeForSearch(searchQuery.trim());
    const pool =
      searchPos === 'all' ? entries : entries.filter((entry) => entry.pos === searchPos);

    if (!q) {
      return { total: pool.length, items: pool.slice(0, 40) };
    }

    const exactOrPrefix: DictionaryEntry[] = [];
    const substringMatches: DictionaryEntry[] = [];

    for (const entry of pool) {
      const w = normalizeForSearch(entry.word);
      const m = normalizeForSearch(entry.meaning);
      const ex = normalizeForSearch(entry.example);

      if (w.startsWith(q) || m.startsWith(q)) {
        exactOrPrefix.push(entry);
      } else if (w.includes(q) || m.includes(q) || ex.includes(q)) {
        substringMatches.push(entry);
      }
    }

    const combined = [...exactOrPrefix, ...substringMatches];
    return { total: combined.length, items: combined.slice(0, 50) };
  }, [entries, searchQuery, searchPos]);

  const startGame = useCallback(
    (selectedMode: GameMode) => {
      const freshUsed = new Set<string>();
      const firstQ = generateQuestion(dictIndex, selectedMode, freshUsed, difficulty);
      if (!firstQ) return;

      setMode(selectedMode);
      setUsedWords(freshUsed);
      setQuestion(firstQ);
      setSelectedIdx(null);
      setScore(0);
      setQuestionNum(1);
      setLives(INITIAL_LIVES);
      setIsNewRecord(false);
      setCopied(false);
      setScreen('quiz');
    },
    [dictIndex, difficulty]
  );

  const finishGame = useCallback(
    (finalScore: number, currentMode: GameMode) => {
      if (currentMode === 'marathon' && finalScore > marathonBest) {
        setMarathonBest(finalScore);
        setIsNewRecord(true);
        try {
          localStorage.setItem(MARATHON_BEST_KEY, String(finalScore));
        } catch {
          // ignore storage quota errors
        }
      }
      setScreen('result');
    },
    [marathonBest]
  );

  const handleSelectOption = useCallback(
    (idx: number) => {
      if (selectedIdx !== null || !question) return;
      setSelectedIdx(idx);

      const isCorrect = question.options[idx]?.isCorrect ?? false;
      if (isCorrect) {
        setScore((s) => s + 1);
      } else if (mode === 'marathon') {
        setLives((l) => l - 1);
      }
    },
    [selectedIdx, question, mode]
  );

  const handleNext = useCallback(() => {
    if (selectedIdx === null || !question) return;

    const targetLength = mode === 'sprint' ? SPRINT_LENGTH : mode === 'fill' ? FILL_LENGTH : null;
    const outOfLives = mode === 'marathon' && lives <= 0;
    const reachedEnd = targetLength !== null && questionNum >= targetLength;

    if (outOfLives || reachedEnd) {
      finishGame(score, mode);
      return;
    }

    const nextQ = generateQuestion(dictIndex, mode, usedWords, difficulty);
    if (!nextQ) {
      finishGame(score, mode);
      return;
    }

    setQuestion(nextQ);
    setSelectedIdx(null);
    setQuestionNum((n) => n + 1);
  }, [
    selectedIdx,
    question,
    mode,
    lives,
    questionNum,
    score,
    finishGame,
    dictIndex,
    usedWords,
    difficulty,
  ]);

  // Keyboard shortcuts: A/B/C or 1/2/3 to answer, Enter/Space for next
  useEffect(() => {
    if (screen !== 'quiz') return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (selectedIdx === null) {
        const key = e.key.toLowerCase();
        if (key === '1' || key === 'a') handleSelectOption(0);
        if (key === '2' || key === 'b') handleSelectOption(1);
        if (key === '3' || key === 'c') handleSelectOption(2);
      } else if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        handleNext();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [screen, selectedIdx, handleSelectOption, handleNext]);

  const totalForMode = mode === 'sprint' ? SPRINT_LENGTH : mode === 'fill' ? FILL_LENGTH : questionNum;
  const funnyTitle = getFunnyTitle(score, totalForMode, mode);

  const copyText = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      const ta = document.createElement('textarea');
      ta.value = text;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
    }
  };

  const handleCopyShare = async () => {
    const text = buildShareText(mode, score, totalForMode, funnyTitle);
    await copyText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 2500);
  };

  const handleShareFacebook = () => {
    const text = buildShareText(mode, score, totalForMode, funnyTitle);
    const currentUrl = window.location.href;
    const fbShareUrl = `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(
      currentUrl
    )}&quote=${encodeURIComponent(text)}`;
    window.open(fbShareUrl, '_blank', 'noopener,noreferrer');
  };

  const handleShareInstagram = async () => {
    const text = buildShareText(mode, score, totalForMode, funnyTitle);
    await copyText(text);

    const file = await generateShareCardFile(mode, score, totalForMode, funnyTitle);
    if (file && navigator.canShare?.({ files: [file] })) {
      try {
        await navigator.share({
          files: [file],
          title: 'Šarišský kvíz | OZ Agregát',
          text,
        });
        return;
      } catch (err) {
        if (err instanceof Error && err.name === 'AbortError') return;
      }
    }

    if (file) {
      const url = URL.createObjectURL(file);
      const a = document.createElement('a');
      a.href = url;
      a.download = file.name;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    }

    setIgCopied(true);
    setTimeout(() => setIgCopied(false), 5000);
  };

  const openReportModal = (entry: DictionaryEntry | null) => {
    setReportEntry(entry);
    setReportReason(REPORT_REASONS[0]);
    setReportNote('');
    setReportSending(false);
    setReportSent(false);
    setReportError(null);
    setReportOpen(true);
  };

  const buildReportText = () => {
    const lines = [`Typ problému: ${reportReason}`];
    if (reportEntry) {
      lines.push(
        `Slovo: ${reportEntry.word} (${reportEntry.pos})`,
        `Preklad: ${reportEntry.meaning}`
      );
      if (reportEntry.example) {
        lines.push(`Ukážková veta: ${reportEntry.example}`);
      }
    }
    if (reportNote.trim()) {
      lines.push(`Poznámka používateľa: ${reportNote.trim()}`);
    }
    lines.push(`Stránka: ${window.location.href}`);
    return lines.join('\n');
  };

  const handleSendReport = () => {
    setReportSending(true);
    setReportError(null);

    const subject = reportEntry
      ? `Chyba v Šarišskom kvíze: ${reportEntry.word}`
      : 'Chyba v Šarišskom kvíze (všeobecné)';

    const iframeName = 'formsubmit-hidden-frame';
    let iframe = document.querySelector<HTMLIFrameElement>(`iframe[name="${iframeName}"]`);
    if (!iframe) {
      iframe = document.createElement('iframe');
      iframe.name = iframeName;
      iframe.style.display = 'none';
      document.body.appendChild(iframe);
    }

    const form = document.createElement('form');
    form.method = 'POST';
    form.action = `https://formsubmit.co/${FORMSUBMIT_TARGET}`;
    form.target = iframeName;
    form.style.display = 'none';

    const fields: Record<string, string> = {
      _subject: subject,
      _template: 'table',
      _captcha: 'false',
      typ: reportReason,
      slovo: reportEntry ? `${reportEntry.word} (${reportEntry.pos})` : 'Všeobecné hlásenie',
      preklad: reportEntry?.meaning ?? '-',
      veta: reportEntry?.example || '-',
      poznamka: reportNote.trim() || '-',
    };

    for (const [key, value] of Object.entries(fields)) {
      const input = document.createElement('input');
      input.type = 'hidden';
      input.name = key;
      input.value = value;
      form.appendChild(input);
    }

    let finished = false;
    const finish = () => {
      if (finished) return;
      finished = true;
      form.remove();
      setReportSending(false);
      setReportSent(true);
    };

    iframe.onload = finish;
    document.body.appendChild(form);
    form.submit();

    // Fallback timeout in case iframe onload is suppressed cross-origin
    setTimeout(finish, 1500);
  };

  const buildMailtoHref = () => {
    const subject = reportEntry
      ? `Chyba v Šarišskom kvíze: ${reportEntry.word}`
      : 'Chyba v Šarišskom kvíze';
    return `mailto:${REPORT_EMAIL}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(
      buildReportText()
    )}`;
  };

  if (loading) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center px-4 text-center">
        <div className="w-10 h-10 border-4 border-saris-sand border-t-saris-terracotta rounded-full animate-spin mb-4" />
        <p className="text-saris-muted font-medium">Načítavam šarišský slovník…</p>
      </div>
    );
  }

  if (error) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center px-4 text-center">
        <div className="bg-white border border-red-200 rounded-2xl p-6 max-w-md shadow-sm">
          <p className="text-red-700 font-semibold mb-2">Chyba načítania</p>
          <p className="text-sm text-saris-muted">{error}</p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen flex flex-col justify-between px-4 py-6 sm:py-10">
      <main className="w-full max-w-lg mx-auto flex-1 flex flex-col justify-center">
        {(screen === 'home' || screen === 'dictionary') && (
          <nav
            className="flex items-center justify-center mb-6"
            aria-label="Hlavná navigácia"
          >
            <div className="inline-flex p-1 rounded-2xl bg-saris-sand border border-stone-200/80 shadow-sm">
              <button
                type="button"
                onClick={() => setScreen('home')}
                className={`px-5 py-2 rounded-xl text-sm font-semibold transition-all flex items-center gap-2 ${
                  screen === 'home'
                    ? 'bg-white text-saris-ink shadow-sm'
                    : 'text-saris-muted hover:text-saris-ink'
                }`}
              >
                <Zap className="w-4 h-4 text-saris-terracotta" />
                <span>Kvíz</span>
              </button>
              <button
                type="button"
                onClick={() => setScreen('dictionary')}
                className={`px-5 py-2 rounded-xl text-sm font-semibold transition-all flex items-center gap-2 ${
                  screen === 'dictionary'
                    ? 'bg-white text-saris-ink shadow-sm'
                    : 'text-saris-muted hover:text-saris-ink'
                }`}
              >
                <Search className="w-4 h-4 text-saris-indigo" />
                <span>Slovníček</span>
              </button>
            </div>
          </nav>
        )}

        {screen === 'home' && (
          <div className="space-y-6">
            {/* Hero Header */}
            <header className="text-center space-y-3">
              <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-saris-sand text-saris-indigo text-xs font-semibold tracking-wide uppercase">
                <BookOpen className="w-3.5 h-3.5" />
                <span>{entries.length.toLocaleString('sk-SK')} slov zo slovníka</span>
              </div>
              <h1 className="font-display text-4xl sm:text-5xl font-bold tracking-tight text-saris-ink">
                Šarišský kvíz
              </h1>
              <p className="text-saris-muted text-sm sm:text-base max-w-md mx-auto leading-relaxed">
                Otestuj si, koľko toho pochytíš zo šarišského nárečia. Možnosti sú vždy z rovnakého
                slovného druhu a po každej otázke uvidíš príklad zo života.
              </p>
            </header>

            {/* Difficulty Toggle */}
            <div className="bg-white/80 border border-stone-200/80 rounded-2xl p-1.5 grid grid-cols-2 gap-1.5 shadow-sm">
              <button
                type="button"
                onClick={() => setDifficulty('common')}
                className={`rounded-xl py-2.5 px-3 text-left transition-all ${
                  difficulty === 'common'
                    ? 'bg-saris-terracotta text-white shadow-sm'
                    : 'text-saris-muted hover:text-saris-ink'
                }`}
              >
                <div className="text-xs font-bold">Bežný režim</div>
                <div
                  className={`text-[11px] mt-0.5 ${
                    difficulty === 'common' ? 'text-white/85' : 'text-saris-muted/80'
                  }`}
                >
                  Živé slová s vetami ({dictIndex.commonPool.length.toLocaleString('sk-SK')})
                </div>
              </button>
              <button
                type="button"
                onClick={() => setDifficulty('expert')}
                className={`rounded-xl py-2.5 px-3 text-left transition-all ${
                  difficulty === 'expert'
                    ? 'bg-saris-indigo text-white shadow-sm'
                    : 'text-saris-muted hover:text-saris-ink'
                }`}
              >
                <div className="text-xs font-bold">Fajnšmeker</div>
                <div
                  className={`text-[11px] mt-0.5 ${
                    difficulty === 'expert' ? 'text-white/85' : 'text-saris-muted/80'
                  }`}
                >
                  Celý slovník aj archaizmy ({dictIndex.expertPool.length.toLocaleString('sk-SK')})
                </div>
              </button>
            </div>

            {/* Game Mode Cards */}
            <section className="space-y-3" aria-label="Herné režimy">
              <button
                onClick={() => startGame('sprint')}
                className="w-full text-left group bg-white hover:bg-saris-sand/40 active:scale-[0.99] transition-all border border-stone-200/90 hover:border-saris-terracotta/50 rounded-2xl p-5 shadow-sm flex items-start gap-4"
              >
                <div className="shrink-0 w-11 h-11 rounded-xl bg-saris-terracotta/10 text-saris-terracotta flex items-center justify-center">
                  <Zap className="w-5 h-5" />
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="font-bold text-lg text-saris-ink group-hover:text-saris-terracotta transition-colors">
                      Rýchly šprint
                    </h2>
                    <span className="text-xs font-semibold px-2.5 py-0.5 rounded-full bg-saris-sand text-saris-ink">
                      10 otázok
                    </span>
                  </div>
                  <p className="text-sm text-saris-muted mt-1">
                    Krátka desaťotázková rozcvička. Prelož šarišské slová do spisovnej slovenčiny.
                  </p>
                </div>
              </button>

              <button
                onClick={() => startGame('marathon')}
                className="w-full text-left group bg-white hover:bg-saris-sand/40 active:scale-[0.99] transition-all border border-stone-200/90 hover:border-saris-indigo/50 rounded-2xl p-5 shadow-sm flex items-start gap-4"
              >
                <div className="shrink-0 w-11 h-11 rounded-xl bg-saris-indigo/10 text-saris-indigo flex items-center justify-center">
                  <Flame className="w-5 h-5" />
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="font-bold text-lg text-saris-ink group-hover:text-saris-indigo transition-colors">
                      Maratón na 3 životy
                    </h2>
                    <span className="text-xs font-semibold px-2.5 py-0.5 rounded-full bg-saris-indigo/10 text-saris-indigo">
                      Rekord: {marathonBest}
                    </span>
                  </div>
                  <p className="text-sm text-saris-muted mt-1">
                    Nekonečný režim až do troch chýb. Najvyššie skóre sa ukladá priamo v prehliadači.
                  </p>
                </div>
              </button>

              <button
                onClick={() => startGame('fill')}
                className="w-full text-left group bg-white hover:bg-saris-sand/40 active:scale-[0.99] transition-all border border-stone-200/90 hover:border-saris-sage/50 rounded-2xl p-5 shadow-sm flex items-start gap-4"
              >
                <div className="shrink-0 w-11 h-11 rounded-xl bg-saris-sage/10 text-saris-sage flex items-center justify-center">
                  <HelpCircle className="w-5 h-5" />
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="font-bold text-lg text-saris-ink group-hover:text-saris-sage transition-colors">
                      Doplň slovo do vety
                    </h2>
                    <span className="text-xs font-semibold px-2.5 py-0.5 rounded-full bg-saris-sand text-saris-ink">
                      10 otázok
                    </span>
                  </div>
                  <p className="text-sm text-saris-muted mt-1">
                    Vyber chýbajúce šarišské slovo tak, aby ukážková veta dávala zmysel.
                  </p>
                </div>
              </button>
            </section>
          </div>
        )}

        {screen === 'dictionary' && (
          <div className="space-y-4">
            <header className="text-center space-y-1">
              <h1 className="font-display text-3xl font-bold text-saris-ink">
                Šarišský slovníček
              </h1>
              <p className="text-xs sm:text-sm text-saris-muted">
                Vyhľadávaj v {entries.length.toLocaleString('sk-SK')} heslách po šarišsky aj po
                slovensky (bez nutnosti písať diakritiku).
              </p>
            </header>

            <div className="relative">
              <Search className="w-4 h-4 text-saris-muted absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Zadaj šarišské slovo alebo spisovný význam..."
                className="w-full rounded-2xl bg-white border border-stone-200/90 pl-11 pr-10 py-3.5 text-sm text-saris-ink placeholder:text-stone-400 shadow-sm focus:outline-none focus:border-saris-indigo"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  className="absolute right-3 top-1/2 -translate-y-1/2 p-1 rounded-lg text-saris-muted hover:text-saris-ink"
                  aria-label="Vymazať vyhľadávanie"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>

            <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
              {SEARCH_POS_FILTERS.map((posItem) => (
                <button
                  key={posItem.id}
                  type="button"
                  onClick={() => setSearchPos(posItem.id)}
                  className={`shrink-0 px-3 py-1.5 rounded-full text-xs font-semibold transition-all border ${
                    searchPos === posItem.id
                      ? 'bg-saris-indigo text-white border-saris-indigo'
                      : 'bg-white text-saris-muted border-stone-200 hover:border-stone-300'
                  }`}
                >
                  {posItem.label}
                </button>
              ))}
            </div>

            <div className="flex items-center justify-between text-xs text-saris-muted px-1">
              <span>
                Nájdených:{' '}
                <strong className="text-saris-ink">
                  {searchResults.total.toLocaleString('sk-SK')}
                </strong>{' '}
                hesiel
              </span>
              {searchResults.total > searchResults.items.length && (
                <span>Zobrazujem prvých {searchResults.items.length}</span>
              )}
            </div>

            <div className="space-y-2.5 max-h-[56vh] overflow-y-auto pr-1">
              {searchResults.items.length === 0 ? (
                <div className="bg-white border border-stone-200/80 rounded-2xl p-6 text-center text-sm text-saris-muted">
                  Nenašli sa žiadne heslá pre „{searchQuery}“. Skús iný tvar slova.
                </div>
              ) : (
                searchResults.items.map((item, idx) => (
                  <div
                    key={`${item.word}-${item.pos}-${idx}`}
                    className="bg-white border border-stone-200/90 rounded-2xl p-4 shadow-sm space-y-1.5"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <span className="font-display text-lg font-bold text-saris-ink">
                          {item.word}
                        </span>
                        <span className="ml-2 text-[11px] font-semibold px-2 py-0.5 rounded-md bg-saris-indigo/10 text-saris-indigo">
                          {POS_LABELS[item.pos] ?? item.pos}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => openReportModal(item)}
                        className="p-1 text-stone-400 hover:text-saris-terracotta transition-colors shrink-0"
                        title="Nahlásiť chybu v hesle"
                        aria-label={`Nahlásiť chybu pre ${item.word}`}
                      >
                        <AlertTriangle className="w-3.5 h-3.5" />
                      </button>
                    </div>
                    <p className="text-sm text-saris-ink font-medium">{item.meaning}</p>
                    {item.example && (
                      <p className="text-xs italic text-saris-muted">„{item.example}“</p>
                    )}
                  </div>
                ))
              )}
            </div>
          </div>
        )}

        {screen === 'quiz' && question && (
          <div className="space-y-5">
            {/* Top Status Bar */}
            <div className="flex items-center justify-between gap-3">
              <button
                onClick={() => setScreen('home')}
                className="inline-flex items-center gap-1.5 text-sm font-semibold text-saris-muted hover:text-saris-ink transition-colors py-1"
              >
                <ArrowLeft className="w-4 h-4" />
                <span>Späť</span>
              </button>

              <div className="flex items-center gap-3">
                {mode === 'marathon' ? (
                  <>
                    <span className="text-xs font-semibold px-2.5 py-1 rounded-full bg-saris-sand text-saris-ink">
                      Skóre: {score}
                    </span>
                    <div className="flex items-center gap-1" aria-label={`Zostávajúce životy: ${lives}`}>
                      {Array.from({ length: INITIAL_LIVES }).map((_, i) => (
                        <Heart
                          key={i}
                          className={`w-4 h-4 transition-all ${
                            i < lives
                              ? 'fill-saris-terracotta text-saris-terracotta scale-100'
                              : 'text-stone-300 scale-90'
                          }`}
                        />
                      ))}
                    </div>
                  </>
                ) : (
                  <span className="text-xs font-semibold px-3 py-1 rounded-full bg-saris-sand text-saris-ink">
                    Otázka {questionNum} / {totalForMode}
                  </span>
                )}
              </div>
            </div>

            {/* Progress bar for finite modes */}
            {mode !== 'marathon' && (
              <div className="w-full h-1.5 bg-saris-sand rounded-full overflow-hidden">
                <div
                  className="h-full bg-saris-terracotta transition-all duration-300 rounded-full"
                  style={{ width: `${(questionNum / totalForMode) * 100}%` }}
                />
              </div>
            )}

            {/* Question Card */}
            <div className="bg-white border border-stone-200/90 rounded-3xl p-6 sm:p-7 shadow-sm space-y-6">
              <div className="space-y-2.5">
                <span className="inline-block text-xs font-semibold px-2.5 py-1 rounded-md bg-saris-indigo/10 text-saris-indigo">
                  {question.posLabel}
                </span>

                {mode === 'fill' ? (
                  <div className="space-y-2">
                    <p className="text-xs uppercase tracking-wider font-semibold text-saris-muted">
                      Doplň chýbajúce šarišské slovo
                    </p>
                    <p className="font-display text-xl sm:text-2xl font-semibold text-saris-ink leading-snug">
                      „{question.prompt}“
                    </p>
                  </div>
                ) : (
                  <div className="space-y-1">
                    <p className="text-xs uppercase tracking-wider font-semibold text-saris-muted">
                      Čo znamená po šarišsky
                    </p>
                    <h2 className="font-display text-3xl sm:text-4xl font-bold text-saris-ink break-words">
                      {question.prompt}
                    </h2>
                  </div>
                )}
              </div>

              {/* A / B / C Options */}
              <div className="space-y-2.5">
                {question.options.map((opt, idx) => {
                  const isAnswered = selectedIdx !== null;
                  const isSelected = selectedIdx === idx;
                  let cardStyle =
                    'bg-saris-cream/60 hover:bg-saris-sand/70 border-stone-200 text-saris-ink';

                  if (isAnswered) {
                    if (opt.isCorrect) {
                      cardStyle =
                        'bg-emerald-50 border-emerald-500 text-emerald-950 ring-1 ring-emerald-500';
                    } else if (isSelected && !opt.isCorrect) {
                      cardStyle = 'bg-red-50 border-red-400 text-red-950';
                    } else {
                      cardStyle = 'bg-stone-50 border-stone-200/70 text-saris-muted opacity-65';
                    }
                  }

                  return (
                    <button
                      key={idx}
                      disabled={isAnswered}
                      onClick={() => handleSelectOption(idx)}
                      className={`w-full text-left rounded-2xl border p-4 transition-all flex items-center gap-3.5 ${cardStyle}`}
                    >
                      <span
                        className={`shrink-0 w-8 h-8 rounded-xl flex items-center justify-center text-sm font-bold ${
                          isAnswered && opt.isCorrect
                            ? 'bg-emerald-600 text-white'
                            : isAnswered && isSelected && !opt.isCorrect
                              ? 'bg-red-500 text-white'
                              : 'bg-white border border-stone-200 text-saris-ink'
                        }`}
                      >
                        {OPTION_LETTERS[idx]}
                      </span>
                      <span className="font-medium text-base leading-snug flex-1">{opt.label}</span>
                    </button>
                  );
                })}
              </div>

              {/* Feedback + Dictionary Example */}
              {selectedIdx !== null && (
                <div className="pt-2 border-t border-stone-100 space-y-4 animate-fade-in">
                  <div className="rounded-2xl bg-saris-sand/60 p-4 space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold uppercase tracking-wider text-saris-indigo">
                        {mode === 'fill' ? 'Význam a celá veta' : 'Ukážka zo slovníka'}
                      </span>
                      <span className="text-xs font-semibold text-saris-muted">
                        {question.entry.word} — {question.entry.meaning}
                      </span>
                    </div>
                    {question.entry.example ? (
                      <p className="text-sm italic text-saris-ink leading-relaxed">
                        „{question.entry.example}“
                      </p>
                    ) : (
                      <p className="text-sm text-saris-muted italic">
                        Pre toto heslo slovník neuvádza ukážkovú vetu.
                      </p>
                    )}
                  </div>

                  <button
                    onClick={handleNext}
                    className="w-full py-3.5 px-5 rounded-2xl bg-saris-terracotta hover:bg-saris-terracottaDark active:scale-[0.99] text-white font-semibold flex items-center justify-center gap-2 transition-all shadow-sm"
                  >
                    <span>
                      {(mode === 'marathon' && lives <= 0) ||
                      (mode !== 'marathon' && questionNum >= totalForMode)
                        ? 'Zobraziť výsledok'
                        : 'Ďalšia otázka'}
                    </span>
                    <ArrowRight className="w-4 h-4" />
                  </button>

                  <div className="flex justify-end">
                    <button
                      type="button"
                      onClick={() => openReportModal(question.entry)}
                      className="inline-flex items-center gap-1.5 text-xs font-medium text-saris-muted hover:text-saris-terracotta transition-colors py-1"
                    >
                      <AlertTriangle className="w-3.5 h-3.5" />
                      <span>Nahlásiť chybu v hesle</span>
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        )}

        {screen === 'result' && (
          <div className="bg-white border border-stone-200/90 rounded-3xl p-6 sm:p-8 shadow-sm text-center space-y-6">
            <div className="space-y-2">
              <div className="text-5xl mb-2" aria-hidden="true">
                {funnyTitle.badge}
              </div>
              {isNewRecord && (
                <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-100 text-amber-900 text-xs font-bold uppercase tracking-wide">
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>Nový rekord maratónu!</span>
                </div>
              )}
              <h2 className="font-display text-2xl sm:text-3xl font-bold text-saris-ink">
                {funnyTitle.title}
              </h2>
              <p className="text-sm text-saris-muted max-w-sm mx-auto leading-relaxed">
                {funnyTitle.subtitle}
              </p>
            </div>

            <div className="rounded-2xl bg-saris-cream border border-stone-200/70 p-5 flex items-center justify-center gap-6">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wider text-saris-muted">
                  Tvoje skóre
                </p>
                <p className="font-display text-4xl font-bold text-saris-terracotta mt-0.5">
                  {mode === 'marathon' ? score : `${score} / ${totalForMode}`}
                </p>
              </div>
              {mode === 'marathon' && (
                <div className="pl-6 border-l border-stone-200">
                  <p className="text-xs font-semibold uppercase tracking-wider text-saris-muted">
                    Osobný rekord
                  </p>
                  <p className="font-display text-4xl font-bold text-saris-indigo mt-0.5 flex items-center justify-center gap-1.5">
                    <Award className="w-6 h-6 text-saris-gold" />
                    {marathonBest}
                  </p>
                </div>
              )}
            </div>

            <div className="space-y-2.5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <button
                  onClick={handleShareFacebook}
                  className="py-3 px-4 rounded-2xl bg-[#1877F2] hover:bg-[#166FE5] active:scale-[0.99] text-white font-semibold flex items-center justify-center gap-2 transition-all shadow-sm"
                >
                  <Share2 className="w-4 h-4" />
                  <span>Zdieľať na Facebook</span>
                </button>
                <button
                  onClick={handleShareInstagram}
                  className="py-3 px-4 rounded-2xl bg-gradient-to-r from-[#833AB4] via-[#E1306C] to-[#F77737] hover:opacity-95 active:scale-[0.99] text-white font-semibold flex items-center justify-center gap-2 transition-all shadow-sm"
                >
                  <Instagram className="w-4 h-4" />
                  <span>{igCopied ? 'Obrázok stiahnutý!' : 'Zdieľať na Instagram'}</span>
                </button>
              </div>

              {igCopied && (
                <p className="text-xs text-saris-indigo bg-saris-indigo/10 rounded-xl px-3 py-2">
                  Obrázok výsledku sa stiahol a text je v schránke — nahraj kartu do Instagram Story alebo príspevku.
                </p>
              )}

              <button
                onClick={handleCopyShare}
                className="w-full py-3 px-5 rounded-2xl bg-saris-indigo hover:bg-saris-indigo/90 active:scale-[0.99] text-white font-semibold flex items-center justify-center gap-2 transition-all"
              >
                {copied ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                <span>{copied ? 'Výsledok skopírovaný!' : 'Skopírovať text výsledku'}</span>
              </button>

              <div className="grid grid-cols-2 gap-2.5">
                <button
                  onClick={() => startGame(mode)}
                  className="py-3 px-4 rounded-2xl bg-saris-terracotta hover:bg-saris-terracottaDark text-white font-semibold flex items-center justify-center gap-2 transition-all"
                >
                  <RotateCcw className="w-4 h-4" />
                  <span>Hrať znova</span>
                </button>
                <button
                  onClick={() => setScreen('home')}
                  className="py-3 px-4 rounded-2xl bg-saris-sand hover:bg-stone-200/80 text-saris-ink font-semibold transition-all"
                >
                  Iný režim
                </button>
              </div>
            </div>
          </div>
        )}
      </main>

      {/* Subtle OZ Agregát Banner */}
      <footer className="w-full max-w-lg mx-auto pt-6 space-y-2">
        <a
          href={OZ_AGREGAT_FB_URL}
          target="_blank"
          rel="noopener noreferrer"
          className="rounded-2xl bg-white/85 hover:bg-white border border-stone-200/80 hover:border-saris-terracotta/40 px-4 py-3 flex items-center justify-between gap-3 text-xs text-saris-muted transition-all group"
        >
          <div className="flex items-center gap-2.5">
            <span className="w-2 h-2 rounded-full bg-saris-terracotta shrink-0" />
            <span>
              Vytvorené pre{' '}
              <strong className="text-saris-ink font-semibold group-hover:text-saris-terracotta transition-colors">
                OZ Agregát
              </strong>{' '}
              na popularizáciu šarišského nárečia.
            </span>
          </div>
          <span className="inline-flex items-center gap-1 text-saris-indigo font-semibold shrink-0">
            <span>Facebook</span>
            <ExternalLink className="w-3.5 h-3.5" />
          </span>
        </a>

        <div className="flex items-center justify-between px-2 text-[11px] text-saris-muted/80">
          <span>Slovník šarišských nárečí – F. Buffa (2004)</span>
          <button
            type="button"
            onClick={() => openReportModal(null)}
            className="inline-flex items-center gap-1 hover:text-saris-terracotta transition-colors"
          >
            <AlertTriangle className="w-3 h-3" />
            <span>Nahlásiť chybu</span>
          </button>
        </div>
        <p className="text-center text-[10px] text-saris-muted/60">
          v{__APP_VERSION__} · {__BUILD_TIME__}
        </p>
      </footer>

      {/* Error Report Modal */}
      {reportOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/40 backdrop-blur-[2px] flex items-end sm:items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="report-title"
        >
          <div className="bg-white w-full max-w-md rounded-3xl p-6 shadow-xl border border-stone-200 space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 id="report-title" className="font-display text-xl font-bold text-saris-ink">
                  Nahlásiť chybu
                </h3>
                <p className="text-xs text-saris-muted mt-0.5">
                  Pomôž nám vylepšiť šarišský slovník a kvíz pre OZ Agregát.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setReportOpen(false)}
                className="p-1.5 rounded-xl text-saris-muted hover:text-saris-ink hover:bg-saris-sand/60 transition-colors"
                aria-label="Zavrieť"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {reportEntry && (
              <div className="rounded-2xl bg-saris-cream border border-stone-200/80 p-3.5 text-xs space-y-1">
                <p className="font-bold text-saris-ink">
                  {reportEntry.word}{' '}
                  <span className="font-normal text-saris-muted">({reportEntry.pos})</span>
                </p>
                <p className="text-saris-muted">Preklad: {reportEntry.meaning}</p>
                {reportEntry.example && (
                  <p className="italic text-saris-muted">„{reportEntry.example}“</p>
                )}
              </div>
            )}

            {reportSent ? (
              <div className="rounded-2xl bg-emerald-50 border border-emerald-200 p-5 text-center space-y-3">
                <div className="w-10 h-10 rounded-full bg-emerald-600 text-white flex items-center justify-center mx-auto">
                  <Check className="w-5 h-5" />
                </div>
                <div className="space-y-1">
                  <p className="font-bold text-emerald-950">Ďakujeme! Hlásenie bolo odoslané.</p>
                  <p className="text-xs text-emerald-800">
                    Pošle sa priamo správcovi na kontrolu a opravu v slovníku.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setReportOpen(false)}
                  className="w-full py-2.5 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-semibold text-sm transition-all"
                >
                  Zavrieť
                </button>
              </div>
            ) : (
              <>
                <div className="space-y-2">
                  <label className="block text-xs font-semibold text-saris-ink">
                    Typ problému
                  </label>
                  <div className="grid grid-cols-2 gap-2">
                    {REPORT_REASONS.map((reason) => (
                      <button
                        key={reason}
                        type="button"
                        onClick={() => setReportReason(reason)}
                        className={`text-left text-xs font-medium px-3 py-2 rounded-xl border transition-all ${
                          reportReason === reason
                            ? 'bg-saris-terracotta/10 border-saris-terracotta text-saris-terracottaDark'
                            : 'bg-white border-stone-200 text-saris-muted hover:border-stone-300'
                        }`}
                      >
                        {reason}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label htmlFor="report-note" className="block text-xs font-semibold text-saris-ink">
                    Poznámka (nepovinné)
                  </label>
                  <textarea
                    id="report-note"
                    rows={3}
                    value={reportNote}
                    onChange={(e) => setReportNote(e.target.value)}
                    placeholder="Napíš správny tvar alebo čo je potrebné opraviť..."
                    className="w-full rounded-2xl border border-stone-200 px-3.5 py-2.5 text-sm text-saris-ink placeholder:text-stone-400 focus:outline-none focus:border-saris-terracotta"
                  />
                </div>

                {reportError && (
                  <p className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-xl px-3 py-2">
                    {reportError}
                  </p>
                )}

                <div className="space-y-2 pt-1">
                  <button
                    type="button"
                    disabled={reportSending}
                    onClick={handleSendReport}
                    className="w-full py-3 px-4 rounded-2xl bg-saris-terracotta hover:bg-saris-terracottaDark disabled:opacity-60 text-white font-semibold text-sm flex items-center justify-center gap-2 transition-all"
                  >
                    <Send className="w-4 h-4" />
                    <span>{reportSending ? 'Odosielam hlásenie…' : 'Odoslať hlásenie'}</span>
                  </button>
                  <a
                    href={buildMailtoHref()}
                    className="w-full py-2.5 px-4 rounded-2xl bg-saris-sand hover:bg-stone-200/80 text-saris-ink font-semibold text-xs flex items-center justify-center gap-1.5 transition-all"
                  >
                    <Mail className="w-3.5 h-3.5" />
                    <span>Otvoriť v e-mailovej aplikácii</span>
                  </a>
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
