import {
  Plugin,
  App,
  PluginManifest,
  MarkdownPostProcessorContext,
} from "obsidian";
import {
  CardType,
  ErrorHandler,
  CardViewerSettings,
  DEFAULT_SETTINGS,
  CardRenderer,
  ImgsRenderer,
} from "./types";
import { createErrorHandler, safeExecute } from "./utils/errorHandler";
import { createCardRenderer } from "./renderers/cardRenderer";
import { createImgsRenderer } from "./renderers/imgsRenderer";
import { createHtmlRenderer, HtmlRenderer } from "./renderers/htmlRenderer";
import { CardViewerSettingTab } from "./settings";

/**
 * Obsidian Card Viewer Plugin
 * 支持多种卡片类型的渲染，包括电影、电视剧、书籍、音乐等
 * 同时支持图片网格和HTML内容的渲染
 */
export default class CardViewerPlugin extends Plugin {
  // 私有属性
  private errorHandler: ErrorHandler;
  private cardRenderer!: CardRenderer;
  private imgsRenderer!: ImgsRenderer;
  private htmlRenderer!: HtmlRenderer;
  private htmlProcessorRegistered: boolean = false;

  // 公共设置
  public settings: CardViewerSettings = DEFAULT_SETTINGS;

  constructor(app: App, manifest: PluginManifest) {
    super(app, manifest);
    this.errorHandler = createErrorHandler();
  }

  /**
   * 插件加载时的主要入口点
   */
  async onload(): Promise<void> {
    try {
      // 1. 加载用户设置
      await this.loadSettings();

      // 2. 初始化所有渲染器
      this.initializeRenderers();

      // 3. 设置用户界面
      this.setupUserInterface();

      // 4. 注册所有处理器
      await this.registerAllProcessors();
    } catch (error) {
      this.errorHandler(error as Error, "onload");
    }
  }

  /**
   * 插件卸载时的清理工作
   */
  onunload(): void {
    // 重置状态
    this.htmlProcessorRegistered = false;
  }

  /**
   * 初始化所有渲染器
   */
  private initializeRenderers(): void {
    this.cardRenderer = createCardRenderer(this.app, () => this.settings);
    this.imgsRenderer = createImgsRenderer(this.app, () => this.settings);
    this.htmlRenderer = createHtmlRenderer(this.app, () => this.settings);
  }

  /**
   * 设置用户界面组件
   */
  private setupUserInterface(): void {
    this.addSettingTab(new CardViewerSettingTab(this.app, this));
  }

  /**
   * 注册所有处理器
   */
  private async registerAllProcessors(): Promise<void> {
    const processors = [
      { name: "Card Processors", fn: () => this.registerCardProcessors() },
      { name: "HTML Processor", fn: () => this.registerHtmlProcessor() },
      { name: "Post Processor", fn: () => this.registerPostProcessor() },
    ];

    for (const processor of processors) {
      await safeExecute(processor.fn, this.errorHandler, processor.name);
    }
  }

  /**
   * 注册卡片类型处理器
   */
  private registerCardProcessors(): void {
    const cardTypes: CardType[] = ["movie", "tv", "book", "music"];

    cardTypes.forEach((type) => {
      this.registerMarkdownCodeBlockProcessor(
        `card-${type}`,
        this.createCardProcessor(type)
      );
    });
  }

  /**
   * 创建特定类型的卡片处理器
   */
  private createCardProcessor(type: CardType) {
    return async (
      source: string,
      el: HTMLElement,
      ctx: MarkdownPostProcessorContext
    ) => {
      try {
        await this.cardRenderer.renderCard(type, source, el, ctx);
      } catch (error) {
        this.renderError(
          el,
          `渲染${type}卡片失败`,
          error instanceof Error ? error : new Error(String(error))
        );
      }
    };
  }

  /**
   * 注册HTML处理器
   */
  private registerHtmlProcessor(): void {
    if (this.settings.enableHtmlParsing && !this.htmlProcessorRegistered) {
      this.registerMarkdownCodeBlockProcessor(
        "html",
        this.createHtmlProcessor()
      );
      this.htmlProcessorRegistered = true;
    }
  }

  /**
   * 创建HTML处理器
   */
  private createHtmlProcessor() {
    return (
      source: string,
      el: HTMLElement,
      ctx: MarkdownPostProcessorContext
    ) => {
      try {
        // 如果启用了预览标记控制，则仅当内容以 <!-- html-preview --> 开头时渲染
        if (this.settings.requireHtmlPreviewMarker) {
          const contentAfterMarker = this.extractPreviewHtmlContent(source);
          if (contentAfterMarker === null) {
            this.renderOriginalCodeBlock(source, el);
            return;
          }
          this.renderHtmlBlock(contentAfterMarker, el, ctx.sourcePath);
          return;
        }

        // 未启用控制时，直接渲染
        this.renderHtmlBlock(source, el, ctx.sourcePath);
      } catch (error) {
        this.renderError(
          el,
          "HTML渲染失败",
          error instanceof Error ? error : new Error(String(error))
        );
      }
    };
  }

  /**
   * 动态更新HTML处理器状态
   */
  public updateHtmlProcessor(): void {
    // 注意：由于Obsidian API限制，无法动态注销已注册的处理器
    // 当前实现需要重新加载插件才能完全生效
    if (this.settings.enableHtmlParsing && !this.htmlProcessorRegistered) {
      this.registerHtmlProcessor();
    }

    // 触发视图刷新
    this.app.workspace?.trigger("layout-change");
  }

  /**
   * 渲染HTML代码块
   */
  private renderHtmlBlock(
    source: string,
    el: HTMLElement,
    sourcePath: string
  ): void {
    const trimmedSource = source.trim();

    // 创建HTML容器
    const htmlContainer = this.createHtmlContainer(el);
    const contentEl = this.createContentArea(htmlContainer);

    // 处理内容
    if (this.isEmptyHtmlContent(trimmedSource)) {
      this.renderEmptyContent(contentEl);
    } else {
      this.htmlRenderer.renderHtml(contentEl, trimmedSource, sourcePath);
    }
  }

  /**
   * 当未满足预览标记要求时，保留原始代码块显示
   */
  private renderOriginalCodeBlock(source: string, el: HTMLElement): void {
    const htmlContainer = this.createHtmlContainer(el);
    const contentEl = this.createContentArea(htmlContainer);
    const pre = contentEl.createEl("pre");
    pre.addClass("card-viewer-original-code");
    pre.createEl("code", { cls: "language-html", text: source });
  }

  /**
   * 提取以预览标记开头的HTML内容
   * 要求：代码块开头（允许空行/空白）必须是 <!-- html-preview -->
   * 返回标记后的剩余内容；不匹配则返回 null
   */
  private extractPreviewHtmlContent(source: string): string | null {
    const match = source.match(/^\s*<!--\s*html-preview\s*-->(?:[\r\n\s]*)[\s\S]*$/);
    if (!match) return null;
    // 再次匹配并提取标记后的剩余内容
    const extract = source.replace(/^\s*<!--\s*html-preview\s*-->(?:[\r\n\s]*)/, "");
    return extract;
  }

  /**
   * 创建HTML容器
   */
  private createHtmlContainer(el: HTMLElement): HTMLElement {
    const container = el.createEl("div", {
      cls: "card-viewer-html-container",
    });

    // 添加类型标识
    const header = container.createEl("div", {
      cls: "card-viewer-html-header",
    });

    const typeEl = header.createEl("span", {
      cls: "card-viewer-html-type",
      text: "HTML",
    });

    return container;
  }

  /**
   * 创建内容区域
   */
  private createContentArea(container: HTMLElement): HTMLElement {
    return container.createEl("div", {
      cls: "card-viewer-html-content",
    });
  }

  /**
   * 渲染空内容占位符
   */
  private renderEmptyContent(contentEl: HTMLElement): void {
    contentEl.createEl("div", {
      cls: "html-viewer-placeholder",
      text: "空的HTML内容",
    });
  }

  /**
   * 检查是否为空HTML内容
   */
  private isEmptyHtmlContent(content: string): boolean {
    if (content.length === 0) return true;

    // 定义媒体标签（需要排除的标签）
    const mediaTags =
      "img|video|audio|source|track|embed|object|iframe|canvas|svg|picture";

    // 检查是否只包含空的HTML标签（排除媒体标签，不含样式、类或ID属性）
    const emptyTagPatterns = [
      new RegExp(
        `^\\s*<(?!(${mediaTags})\\b)\\w+(?:\\s+(?!style|class|id)[^=]*(?:="[^"]*")?)*>\\s*<\/(?!(${mediaTags})\\b)\\w+>\\s*$`,
        "i"
      ),
      new RegExp(
        `^\\s*<(?!(${mediaTags})\\b)\\w+(?:\\s+(?!style|class|id)[^=]*(?:="[^"]*")?)*\\/>\\s*$`,
        "i"
      ),
    ];

    return emptyTagPatterns.some(
      (pattern) =>
        pattern.test(content) && !/\b(?:style|class|id)\s*=/.test(content)
    );
  }

  /**
   * 注册后处理器
   */
  private registerPostProcessor(): void {
    this.registerMarkdownPostProcessor(
      async (el: HTMLElement, ctx: MarkdownPostProcessorContext) => {
        try {
          await Promise.all([
            this.processCardBlocks(el, ctx),
            this.processImgsBlocks(el, ctx),
          ]);
        } catch (error) {
          // 静默处理错误，避免影响其他内容渲染
          console.warn("CardViewer: Post processor error:", error);
        }
      }
    );
  }

  /**
   * 处理卡片代码块
   */
  private async processCardBlocks(
    el: HTMLElement,
    ctx: MarkdownPostProcessorContext
  ): Promise<void> {
    const cardCodeBlocks = el.querySelectorAll(
      'pre > code[class*="language-card"]'
    );

    for (const codeBlock of Array.from(cardCodeBlocks)) {
      const htmlCodeBlock = codeBlock as HTMLElement;
      const cardType = this.extractCardType(htmlCodeBlock.className);

      if (!cardType) continue;

      await this.processCardBlock(htmlCodeBlock, cardType, ctx);
    }
  }

  /**
   * 从类名中提取卡片类型
   */
  private extractCardType(className: string): string | null {
    const cardMatch = className.match(/language-card-([a-z]+)/);
    return cardMatch ? cardMatch[1] : null;
  }

  /**
   * 处理单个卡片代码块
   */
  private async processCardBlock(
    codeBlock: HTMLElement,
    cardType: string,
    ctx: MarkdownPostProcessorContext
  ): Promise<void> {
    const codeContent = codeBlock.textContent || "";
    const preElement = codeBlock.parentElement;

    if (!preElement?.parentNode) return;

    // 创建卡片容器并渲染
    const cardContainer = document.createElement("div");
    await this.cardRenderer.renderCard(
      cardType,
      codeContent,
      cardContainer,
      ctx
    );

    // 替换原始代码块
    preElement.parentNode.replaceChild(cardContainer, preElement);
  }

  /**
   * 处理图片网格代码块
   */
  private async processImgsBlocks(
    el: HTMLElement,
    ctx: MarkdownPostProcessorContext
  ): Promise<void> {
    const imgsCodeBlocks = el.querySelectorAll(
      'pre > code[class*="language-imgs"]'
    );

    for (const codeBlock of Array.from(imgsCodeBlocks)) {
      await this.processImgsBlock(codeBlock as HTMLElement, ctx);
    }
  }

  /**
   * 处理单个图片网格代码块
   */
  private async processImgsBlock(
    codeBlock: HTMLElement,
    ctx: MarkdownPostProcessorContext
  ): Promise<void> {
    const codeContent = codeBlock.textContent || "";
    const preElement = codeBlock.parentElement;

    if (!preElement?.parentNode) return;

    // 创建图片网格容器并渲染
    const gridContainer = document.createElement("div");
    gridContainer.className = "card-viewer-imgs-grid-container";
    await this.imgsRenderer.renderImgsGrid(codeContent, gridContainer, ctx);

    // 替换原始代码块
    preElement.parentNode.replaceChild(gridContainer, preElement);
  }

  /**
   * 渲染错误信息
   */
  private renderError(el: HTMLElement, message: string, error: Error): void {
    if (el && typeof el.createEl === "function") {
      el.createEl("div", {
        text: `${message}: ${(error as Error).message}`,
        cls: "card-viewer-error",
      });
    }
  }

  /**
   * 合并已保存设置与默认值。
   * cardFields 是嵌套结构，浅合并会丢失新增的卡片类型，所以逐层补齐。
   */
  private mergeSettings(loadedData: unknown): CardViewerSettings {
    const data = (loadedData ?? {}) as Partial<CardViewerSettings>;
    const merged: CardViewerSettings = {
      ...DEFAULT_SETTINGS,
      ...data,
      cardFields: {
        movie: { ...DEFAULT_SETTINGS.cardFields.movie },
        tv: { ...DEFAULT_SETTINGS.cardFields.tv },
        book: { ...DEFAULT_SETTINGS.cardFields.book },
        music: { ...DEFAULT_SETTINGS.cardFields.music },
      },
    };

    const savedFields = data.cardFields;
    if (savedFields && typeof savedFields === "object") {
      (Object.keys(merged.cardFields) as CardType[]).forEach((type) => {
        const saved = savedFields[type];
        if (saved && typeof saved === "object") {
          merged.cardFields[type] = { ...merged.cardFields[type], ...saved };
        }
      });
    }

    return merged;
  }

  /**
   * 加载用户设置
   */
  async loadSettings(): Promise<void> {
    try {
      const loadedData = await this.loadData();
      this.settings = this.mergeSettings(loadedData);
    } catch (error) {
      console.warn("CardViewer: Failed to load settings:", error);
      this.settings = { ...DEFAULT_SETTINGS };
    }
  }

  /**
   * 保存用户设置
   */
  async saveSettings(): Promise<void> {
    try {
      await this.saveData(this.settings);
    } catch (error) {
      console.error("CardViewer: Failed to save settings:", error);
      throw error;
    }
  }
}
