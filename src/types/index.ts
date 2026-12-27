export interface CardData {
  type: string;
  title: string;
  id?: string | number;
  release_date?: string;
  region?: string;
  rating?: number;
  runtime?: number;
  genres?: string;
  overview?: string;
  poster?: string;
  author?: string;
  publisher?: string;
  isbn?: string;
  pages?: number;
  album?: string;
  duration?: number;
  url?: string;
  source?: string;
  external_url?: string;
}

export interface ImageData {
  alt: string;
  src: string;
  title: string;
}

import { MarkdownPostProcessorContext } from 'obsidian';

export interface RenderContext {
  el: HTMLElement;
  ctx: MarkdownPostProcessorContext;
}

export type CardType = 'movie' | 'tv' | 'book' | 'music';

export type CardFieldKey =
  | 'rating'
  | 'release_date'
  | 'region'
  | 'runtime'
  | 'genres'
  | 'overview'
  | 'author'
  | 'album'
  | 'duration'
  | 'publisher'
  | 'isbn'
  | 'pages';

export type CardFieldSettings = Partial<Record<CardFieldKey, boolean>>;
export type CardFieldsSettings = Record<CardType, CardFieldSettings>;

export const CARD_TYPE_ORDER: CardType[] = ['movie', 'tv', 'book', 'music'];

export const CARD_TYPE_LABELS: Record<CardType, string> = {
  movie: '电影 (card-movie)',
  tv: '剧集 (card-tv)',
  book: '书籍 (card-book)',
  music: '音乐 (card-music)',
};

export const CARD_FIELD_LABELS: Record<CardFieldKey, string> = {
  rating: '评分',
  release_date: '日期',
  region: '地区',
  runtime: '时长（分钟）',
  genres: '类型',
  overview: '简介',
  author: '作者',
  album: '专辑',
  duration: '时长（秒）',
  publisher: '出版社',
  isbn: 'ISBN',
  pages: '页数',
};

/** 每种卡片类型可用的字段列表（顺序即设置面板中的显示顺序） */
export const CARD_TYPE_FIELDS: Record<CardType, CardFieldKey[]> = {
  movie: ['release_date', 'region', 'runtime', 'rating', 'genres', 'overview'],
  tv: ['release_date', 'region', 'runtime', 'rating', 'genres', 'overview'],
  book: ['release_date', 'author', 'publisher', 'isbn', 'pages', 'rating', 'genres', 'overview'],
  music: ['release_date', 'author', 'album', 'duration', 'rating', 'genres', 'overview'],
};

const allEnabled = (fields: CardFieldKey[]): CardFieldSettings =>
  fields.reduce<CardFieldSettings>((acc, field) => {
    acc[field] = true;
    return acc;
  }, {});

export interface ErrorHandler {
  (error: Error, context?: string): void;
}

export interface CardParser {
  parseCard(type: string, content: string): CardData | null;
}

export interface CardRenderer {
  renderCard(type: string, source: string, el: HTMLElement, ctx: MarkdownPostProcessorContext): Promise<void>;
}

export interface ImgsRenderer {
  renderImgsGrid(source: string, el: HTMLElement, ctx: MarkdownPostProcessorContext): Promise<void>;
}

export interface CardViewerSettings {
  enableHtmlParsing: boolean;
  requireHtmlPreviewMarker: boolean;
  posterAltMode: "empty" | "title";
  localImagePathPrefix: string;
  /** 每种卡片类型要显示的字段，false 表示隐藏，undefined 视为显示 */
  cardFields: CardFieldsSettings;
}

export const DEFAULT_SETTINGS: CardViewerSettings = {
  enableHtmlParsing: true,
  requireHtmlPreviewMarker: false,
  posterAltMode: "title",
  localImagePathPrefix: "",
  cardFields: {
    movie: allEnabled(CARD_TYPE_FIELDS.movie),
    tv: allEnabled(CARD_TYPE_FIELDS.tv),
    book: allEnabled(CARD_TYPE_FIELDS.book),
    music: allEnabled(CARD_TYPE_FIELDS.music),
  },
};
