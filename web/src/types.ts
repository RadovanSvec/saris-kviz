export interface DictionaryEntry {
  word: string;
  pos: string;
  meaning: string;
  example: string;
}

export type GameMode = 'sprint' | 'marathon' | 'fill';

export type Difficulty = 'common' | 'expert';

export interface QuizOption {
  label: string;
  isCorrect: boolean;
}

export interface QuizQuestion {
  entry: DictionaryEntry;
  prompt: string;
  maskedSentence?: string;
  options: QuizOption[];
  posLabel: string;
}

export interface FunnyTitle {
  title: string;
  subtitle: string;
  badge: string;
}
