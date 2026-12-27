import { App, MarkdownPostProcessorContext, setIcon, Keymap } from "obsidian";
import {
  CardData,
  CardFieldKey,
  CardRenderer,
  CardType,
  CardViewerSettings,
} from "../types";
import { cardParser } from "../parsers/cardParser";
import {
  createImagePathProcessor,
  ImagePathProcessor,
} from "../utils/imagePathProcessor";

export class CardRendererImpl implements CardRenderer {
  private imagePathProcessor: ImagePathProcessor;

  constructor(private app: App, private getSettings: () => CardViewerSettings) {
    this.imagePathProcessor = createImagePathProcessor(app, getSettings);
  }

  async renderCard(
    type: string,
    source: string,
    el: HTMLElement,
    ctx: MarkdownPostProcessorContext
  ): Promise<void> {
    if (!el || typeof el.createEl !== "function") {
      return;
    }

    const card = cardParser.parseCard(type, source);
    if (!card) {
      el.createEl("div", { text: "Invalid card format" });
      return;
    }

    const cardEl = el.createEl("div", { cls: "card-viewer-card" });
    const cardContent = cardEl.createEl("div", { cls: "card-viewer-content" });
    const posterSection = cardContent.createEl("div", {
      cls: "card-viewer-poster-section",
    });
    const infoSection = cardContent.createEl("div", {
      cls: "card-viewer-info-section",
    });

    // 添加整个卡片的点击事件
    this.addCardClickHandler(cardEl, card, ctx.sourcePath);

    // 渲染卡片头部
    this.renderCardHeader(infoSection, card);

    // 渲染评分信息
    this.renderRating(infoSection, card);

    // 渲染详细信息
    this.renderDetails(infoSection, card);

    // 渲染海报
    this.renderPoster(posterSection, card, ctx.sourcePath);

    // 渲染其他信息
    this.renderAdditionalInfo(infoSection, card);
  }

  private addCardClickHandler(cardEl: HTMLElement, card: CardData, sourcePath: string): void {
    if (card.id || (card.type === "music" && card.url) || card.external_url) {
      cardEl.addClass("card-viewer-clickable");
      cardEl.addEventListener("click", (e) => {
        e.preventDefault();

        // 优先使用 external_url
        if (card.external_url) {
          // 检查是否包含明确的协议头（如 http://, https://, obsidian://, file:// 等）
          if (/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(card.external_url)) {
            window.open(card.external_url, "_blank");
          } else {
            // 如果是内部链接（如相对路径或 wiki 链接），使用 Obsidian 的打开方式
            // 根据是否按下了 Ctrl/Cmd 等修饰键，决定是在当前页签打开还是新页签打开
            const newLeaf = Keymap.isModEvent(e);
            this.app.workspace.openLinkText(card.external_url, sourcePath, newLeaf);
          }
          return;
        }

        if (card.type === "music" && card.url) {
          window.open(card.url, "_blank");
        } else if (card.id) {
          const baseUrl = this.getBaseUrl(card);
          window.open(`${baseUrl}${card.id}`, "_blank");
        }
      });
    }
  }

  private getBaseUrl(card: CardData): string {
    // 根据 source 和 type 确定跳转链接
    if (card.source === "douban") {
      if (card.type === "movie" || card.type === "tv") {
        return "https://movie.douban.com/subject/";
      } else if (card.type === "book") {
        return "https://book.douban.com/subject/";
      } else {
        return "https://movie.douban.com/subject/";
      }
    } else {
      // 默认使用 TMDB
      if (card.type === "tv") {
        return "https://www.themoviedb.org/tv/";
      } else if (card.type === "book") {
        return "https://book.douban.com/subject/";
      } else {
        return "https://www.themoviedb.org/movie/";
      }
    }
  }

  private renderCardHeader(infoSection: HTMLElement, card: CardData): void {
    const headerEl = infoSection.createEl("div", { cls: "card-viewer-header" });
    const titleEl = headerEl.createEl("h3", {
      text: card.title,
      cls: "card-viewer-title",
    });
    const headerRightEl = headerEl.createEl("div", {
      cls: "card-viewer-header-right",
    });
    headerRightEl.createEl("span", {
      text: card.type.toUpperCase(),
      cls: `card-viewer-type card-viewer-type-${card.type}`,
    });
  }

  private renderRating(infoSection: HTMLElement, card: CardData): void {
    if (card.rating && this.isFieldVisible(card, "rating")) {
      const metaEl = infoSection.createEl("div", { cls: "card-viewer-meta" });
      const ratingEl = metaEl.createEl("div", {
        cls: "card-viewer-rating",
      });
      const starsContainer = ratingEl.createEl("div", {
        cls: "card-viewer-stars",
      });

      this.renderStars(starsContainer, card.rating);

      ratingEl.createSpan({
        text: card.rating.toFixed(1),
        cls: "card-viewer-rating-text",
      });
    }
  }

  private renderStars(container: HTMLElement, rating: number): void {
    const starRating = rating / 2; // 转换为5星制
    for (let i = 0; i < 5; i++) {
      const isFull = i < Math.floor(starRating);
      const starEl = container.createEl("span", {
        cls: `card-viewer-star ${isFull ? "full" : "empty"}`,
      });

      // Use Obsidian's setIcon method instead of creating SVG manually
      setIcon(starEl, "star");
    }
  }

  private renderDetails(infoSection: HTMLElement, card: CardData): void {
    const detailsEl = infoSection.createEl("div", {
      cls: "card-viewer-details",
    });

    // 添加发行日期到详细信息中
    if (this.isFieldVisible(card, "release_date")) {
      this.addDetail(detailsEl, "日期", card.release_date);
    }

    if (card.type === "music") {
      if (this.isFieldVisible(card, "author")) {
        this.addDetail(detailsEl, "作者", card.author);
      }
      if (this.isFieldVisible(card, "album")) {
        this.addDetail(detailsEl, "专辑", card.album);
      }
      // 将秒钟转换为分钟:秒钟格式
      if (card.duration && this.isFieldVisible(card, "duration")) {
        const minutes = Math.floor(card.duration / 60);
        const seconds = card.duration % 60;
        this.addDetail(
          detailsEl,
          "时长",
          `${minutes}:${seconds.toString().padStart(2, "0")}`
        );
      }
    } else if (card.type === "book") {
      if (this.isFieldVisible(card, "author")) {
        this.addDetail(detailsEl, "作者", card.author);
      }
      if (card.pages && this.isFieldVisible(card, "pages")) {
        this.addDetail(detailsEl, "页数", `${card.pages}页`);
      }
      if (this.isFieldVisible(card, "publisher")) {
        this.addDetail(detailsEl, "出版社", card.publisher);
      }
      if (this.isFieldVisible(card, "isbn")) {
        this.addDetail(detailsEl, "ISBN", card.isbn);
      }
    } else {
      if (this.isFieldVisible(card, "region")) {
        this.addDetail(detailsEl, "地区", card.region);
      }
      if (card.runtime && this.isFieldVisible(card, "runtime"))
        this.addDetail(detailsEl, "时长", `${card.runtime}分钟`);
    }
  }

  private renderPoster(posterSection: HTMLElement, card: CardData, sourcePath: string): void {
    if (card.poster) {
      const imageSrc = this.imagePathProcessor.processImagePath(card.poster, sourcePath);
      const settings = this.getSettings();
      const altText = settings.posterAltMode === "empty" ? "" : (card.title || "海报图片");

      const posterContainer = posterSection.createEl("div", {
        cls: "card-viewer-poster-container",
      });
      const posterEl = posterContainer.createEl("img", {
        cls: "card-viewer-poster card-viewer-poster-image",
        attr: {
          src: imageSrc,
          alt: altText,
        },
      });

      // 图片加载处理
      posterEl.onerror = () => {
        posterEl.addClass("hidden");
        const errorEl = posterContainer.createEl("div", {
          cls: "card-viewer-poster-error",
        });
        errorEl.createEl("div", {
          text: "📷",
          cls: "card-viewer-error-icon",
        });
        errorEl.createEl("div", {
          text: "图片加载失败",
          cls: "card-viewer-error-text",
        });
      };

      posterEl.onload = () => {
        posterEl.addClass("loaded");
      };
    } else {
      // 没有图片时显示占位符
      const placeholderEl = posterSection.createEl("div", {
        cls: "card-viewer-poster-placeholder",
        text: "暂无图片",
      });
    }
  }

  private renderAdditionalInfo(infoSection: HTMLElement, card: CardData): void {
    const detailsEl = infoSection.querySelector(
      ".card-viewer-details"
    ) as HTMLElement;
    if (!detailsEl) return;

    // 其他详细信息
    if (this.isFieldVisible(card, "genres")) {
      this.addDetail(detailsEl, "类型", card.genres, "genres");
    }

    // 简介（不显示标题）
    if (card.overview && this.isFieldVisible(card, "overview")) {
      const overviewEl = detailsEl.createEl("div", {
        cls: "card-viewer-overview",
      });
      const overviewText = overviewEl.createEl("div", {
        text: card.overview,
        cls: "card-viewer-overview-text",
      });
    }
  }

  /**
   * 判断字段在当前卡片类型下是否允许显示。
   * 未配置（旧版 data.json / 新字段）一律视为显示，保证向后兼容。
   */
  private isFieldVisible(card: CardData, field: CardFieldKey): boolean {
    const config = this.getSettings().cardFields?.[card.type as CardType];
    const value = config?.[field];
    return value === undefined ? true : value;
  }

  private addDetail(
    detailsEl: HTMLElement,
    label: string,
    value?: string | number,
    className: string = ""
  ): void {
    if (value) {
      const detailEl = detailsEl.createEl("div", {
        cls: `card-viewer-detail ${className}`,
      });
      detailEl.createEl("span", {
        text: `${label}: `,
        cls: "card-viewer-label",
      });

      if (className === "genres") {
        // 为genres创建标签
        const genresContainer = detailEl.createEl("div", {
          cls: "card-viewer-genres-container",
        });
        const genres = value
          .toString()
          .split(/[,，]/)
          .map((g) => g.trim())
          .filter((g) => g);
        genres.forEach((genre) => {
          if (genre) {
            genresContainer.createEl("span", {
              text: genre,
              cls: "card-viewer-genre-tag",
            });
          }
        });
      } else {
        detailEl.createSpan({
          text: value.toString(),
          cls: "card-viewer-value",
        });
      }
    }
  }
}

export const createCardRenderer = (app: App, getSettings: () => CardViewerSettings): CardRenderer => {
  return new CardRendererImpl(app, getSettings);
};
