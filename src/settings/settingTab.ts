import { App, Modal, Notice, PluginSettingTab, Setting } from "obsidian";
import {
  CARD_FIELD_LABELS,
  CARD_TYPE_FIELDS,
  CARD_TYPE_LABELS,
  CARD_TYPE_ORDER,
  CardFieldKey,
  CardType,
  CardViewerSettings,
} from '../types';
import type CardViewerPlugin from '../main';

// 确认对话框Modal类
class ConfirmModal extends Modal {
  private resolve: (value: boolean) => void;
  private title: string;
  private message: string;
  private confirmText: string;
  private cancelText: string;

  constructor(app: App, title: string, message: string, confirmText: string, cancelText: string, resolve: (value: boolean) => void) {
    super(app);
    this.title = title;
    this.message = message;
    this.confirmText = confirmText;
    this.cancelText = cancelText;
    this.resolve = resolve;
  }

  onOpen() {
    const { contentEl, titleEl } = this;
    
    titleEl.setText(this.title);
    contentEl.empty();
    
    // 添加消息文本
    const messageEl = contentEl.createEl('p', {
      cls: 'card-viewer-settings-message'
    });
    messageEl.setText(this.message);
    
    // 添加按钮容器
    const buttonContainer = contentEl.createEl('div', {
      cls: 'card-viewer-settings-button-container'
    });
    
    // 取消按钮
    const cancelButton = buttonContainer.createEl('button');
    cancelButton.setText(this.cancelText);
    cancelButton.onclick = () => {
      this.close();
      this.resolve(false);
    };
    
    // 确认按钮
    const confirmButton = buttonContainer.createEl('button');
    confirmButton.setText(this.confirmText);
    confirmButton.addClass('mod-cta');
    confirmButton.onclick = () => {
      this.close();
      this.resolve(true);
    };
  }

  onClose() {
    const { contentEl } = this;
    contentEl.empty();
  }
}

export class CardViewerSettingTab extends PluginSettingTab {
  plugin: CardViewerPlugin;

  constructor(app: App, plugin: CardViewerPlugin) {
    super(app, plugin);
    this.plugin = plugin;
  }

  display(): void {
    const { containerEl } = this;

    containerEl.empty();

    containerEl.createEl('h2', { text: 'Card Viewer 设置' });

    new Setting(containerEl)
      .setName('本地图片路径前缀')
      .setDesc('可选。仅当 Obsidian 解析和原路径查找均失败时，在路径前添加此前缀再次查找。例如填写 site，可将 attachments/cover.jpg 映射到 site/attachments/cover.jpg。')
      .addText(text => text
        .setPlaceholder('例如：site')
        .setValue(this.plugin.settings.localImagePathPrefix)
        .onChange(async (value) => {
          this.plugin.settings.localImagePathPrefix = value.trim().replace(/^\/+|\/+$/g, '');
          await this.plugin.saveSettings();
          this.plugin.app.workspace?.trigger('layout-change');
        }));

    new Setting(containerEl)
      .setName('海报图片 Alt 文本模式')
      .setDesc('选择海报图片的 alt 属性内容模式。选择"空"可以解决部分主题下未加载时的边框问题。')
      .addDropdown(dropdown => dropdown
        .addOption('empty', '空 (empty)')
        .addOption('title', '卡片标题 (title)')
        .setValue(this.plugin.settings.posterAltMode || 'title')
        .onChange(async (value: string) => {
          if (value === "empty" || value === "title") {
            this.plugin.settings.posterAltMode = value;
            await this.plugin.saveSettings();
            new Notice('海报图片 Alt 文本模式已更新，正在重启插件...');
            await this.restartPlugin();
          }
        }));

    new Setting(containerEl)
      .setName('启用 HTML 解析')
      .setDesc('是否启用 HTML 代码块的解析和渲染功能')
      .addToggle(toggle => toggle
        .setValue(this.plugin.settings.enableHtmlParsing)
        .onChange(async (value) => {
          if (!value && this.plugin.settings.enableHtmlParsing) {
            // 禁用时显示确认对话框
            const confirmed = await this.showConfirmDialog(
              '确认禁用 HTML 解析',
              '禁用 HTML 解析功能需要重启插件才能完全生效。\n\n是否确认禁用并立即重启插件？',
              '确认并重启',
              '取消'
            );
            
            if (confirmed) {
              this.plugin.settings.enableHtmlParsing = value;
              this.plugin.settings.requireHtmlPreviewMarker = false;
              await this.plugin.saveSettings();
              new Notice('HTML解析已禁用，正在重启插件...');
              // 重启插件
              await this.restartPlugin();
            } else {
              // 用户取消，恢复开关状态
              toggle.setValue(true);
              return;
            }
          } else {
            // 启用时直接生效
            this.plugin.settings.enableHtmlParsing = value;
            await this.plugin.saveSettings();
            this.plugin.updateHtmlProcessor();
            if (value) {
              new Notice('HTML解析已启用');
            }
            // 刷新设置面板，使依赖项显示/隐藏
            this.display();
          }
        }));

    // 仅当启用 HTML 解析时才显示预览标记控制开关
    if (this.plugin.settings.enableHtmlParsing) {
      new Setting(containerEl)
        .setName('使用预览标记精确控制 HTML 渲染')
        .setDesc('启用后，仅当 ```html 代码块开头包含 <!-- html-preview -->（允许空行/空白）时才渲染；否则保持原始代码显示。')
        .addToggle(toggle => toggle
          .setValue(this.plugin.settings.requireHtmlPreviewMarker)
          .onChange(async (value) => {
            if (value && !this.plugin.settings.requireHtmlPreviewMarker) {
              this.plugin.settings.requireHtmlPreviewMarker = true;
              await this.plugin.saveSettings();
              new Notice('HTML 预览标记控制已启用，正在重启插件...');
              await this.restartPlugin();
            } else if (!value && this.plugin.settings.requireHtmlPreviewMarker) {
              // 禁用预览标记控制可即时生效
              this.plugin.settings.requireHtmlPreviewMarker = false;
              await this.plugin.saveSettings();
              new Notice('已禁用 HTML 预览标记控制');
              await this.restartPlugin();
            }
          })
        );
    }
    // ── 卡片字段显示 ──────────────────────────────────
    containerEl.createEl('h2', { text: '卡片字段显示' });
    containerEl.createEl('p', {
      cls: 'card-viewer-settings-desc',
      text: '勾选每种卡片类型要显示的字段；取消勾选的字段不会渲染（不占行、不留空白）。改动后点最下面的「重启插件」，或重开笔记才能生效。',
    });

    CARD_TYPE_ORDER.forEach((type) => {
      const typeWrap = containerEl.createEl('div', { cls: 'card-viewer-settings-group' });
      typeWrap.createEl('h3', { text: CARD_TYPE_LABELS[type] });

      CARD_TYPE_FIELDS[type].forEach((field) => {
        new Setting(typeWrap)
          .setName(CARD_FIELD_LABELS[field])
          .addToggle((toggle) =>
            toggle
              .setValue(this.getFieldValue(type, field))
              .onChange(async (value) => {
                this.setFieldValue(type, field, value);
                await this.plugin.saveSettings();
              })
          );
      });

      new Setting(typeWrap)
        .setName('批量操作')
        .setDesc('一键开启或关闭该类型的全部字段')
        .addButton((btn) =>
          btn.setButtonText('全选').onClick(async () => {
            CARD_TYPE_FIELDS[type].forEach((f) => this.setFieldValue(type, f, true));
            await this.plugin.saveSettings();
            this.display();
          })
        )
        .addButton((btn) =>
          btn.setButtonText('全不选').onClick(async () => {
            CARD_TYPE_FIELDS[type].forEach((f) => this.setFieldValue(type, f, false));
            await this.plugin.saveSettings();
            this.display();
          })
        );
    });

    new Setting(containerEl)
      .setName('让字段设置立即生效')
      .setDesc('字段改动不会重绘已打开的笔记，点右侧按钮重启插件即可立即生效。')
      .addButton((btn) =>
        btn
          .setButtonText('重启插件')
          .setCta()
          .onClick(async () => {
            await this.plugin.saveSettings();
            await this.restartPlugin();
          })
      );
  }

  // 读取某个字段的显示开关（未设置视为显示）
  private getFieldValue(type: CardType, field: CardFieldKey): boolean {
    const value = this.plugin.settings.cardFields?.[type]?.[field];
    return value === undefined ? true : value;
  }

  // 写入某个字段的显示开关
  private setFieldValue(type: CardType, field: CardFieldKey, value: boolean): void {
    if (!this.plugin.settings.cardFields) {
      this.plugin.settings.cardFields = { movie: {}, tv: {}, book: {}, music: {} };
    }
    const typeSettings = this.plugin.settings.cardFields;
    if (!typeSettings[type]) {
      typeSettings[type] = {};
    }
    typeSettings[type][field] = value;
  }

  // 显示确认对话框
  private async showConfirmDialog(title: string, message: string, confirmText: string, cancelText: string): Promise<boolean> {
    return new Promise((resolve) => {
      const modal = new ConfirmModal(this.app, title, message, confirmText, cancelText, resolve);
      modal.open();
    });
  }

  // 重启插件
  private async restartPlugin(): Promise<void> {
    const pluginId = this.plugin.manifest.id;
    // @ts-ignore - Obsidian internal API
    const plugins = this.app.plugins;
    
    try {
      // 禁用插件
      await plugins.disablePlugin(pluginId);
      // 等待一小段时间确保完全卸载
      await new Promise(resolve => setTimeout(resolve, 100));
      // 重新启用插件
      await plugins.enablePlugin(pluginId);
      
      // 等待插件完全加载后重新打开设置页面
      setTimeout(() => {
        try {
          // 获取重新加载后的插件实例
          const reloadedPlugin = plugins.plugins[pluginId];
          if (reloadedPlugin) {
            // 打开插件设置
            // @ts-ignore - Obsidian internal API
            this.app.setting.open();
            // @ts-ignore - Obsidian internal API
            this.app.setting.openTabById(pluginId);
            new Notice('插件重启完成，设置页面已重新打开');
          } else {
            new Notice('插件重启完成');
          }
        } catch (settingError) {
          console.error('Failed to reopen settings:', settingError);
          new Notice('插件重启完成');
        }
      }, 200);
      
    } catch (error) {
      new Notice('插件重启失败，请手动重启');
      console.error('Plugin restart failed:', error);
    }
  }
}
