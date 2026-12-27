import assert from "node:assert/strict";
import test from "node:test";
import { build } from "esbuild";

const buildResult = await build({
  entryPoints: ["src/renderers/cardRenderer.ts"],
  bundle: true,
  format: "esm",
  platform: "node",
  write: false,
  plugins: [
    {
      name: "obsidian-mock",
      setup(builder) {
        builder.onResolve({ filter: /^obsidian$/ }, () => ({
          path: "obsidian",
          namespace: "obsidian-mock",
        }));
        builder.onLoad({ filter: /.*/, namespace: "obsidian-mock" }, () => ({
          loader: "js",
          contents: `
            export function setIcon() {}
            export const Keymap = { isModEvent: () => false };
            export class TFile {
              static [Symbol.hasInstance](value) {
                return value?.isTFile === true;
              }
            }
            export function normalizePath(path) {
              return path.replace(/\\\\/g, "/").replace(/\\/+/g, "/").replace(/\\/$/, "");
            }
          `,
        }));
      },
    },
  ],
});

const moduleUrl = `data:text/javascript;base64,${Buffer.from(
  buildResult.outputFiles[0].text
).toString("base64")}`;
const { CardRendererImpl } = await import(moduleUrl);

/** 最小化的 Obsidian 扩展元素（createEl / createSpan / querySelector） */
class FakeEl {
  constructor(tagName) {
    this.tagName = tagName;
    this.children = [];
    this.classes = [];
    this.text = "";
  }
  createEl(tagName, opts = {}) {
    const el = new FakeEl(tagName);
    if (opts.cls) el.classes = String(opts.cls).split(/\s+/).filter(Boolean);
    if (opts.text) el.text = String(opts.text);
    this.children.push(el);
    return el;
  }
  createSpan(opts = {}) {
    return this.createEl("span", opts);
  }
  addClass(cls) {
    this.classes.push(cls);
  }
  addEventListener() {}
  querySelector(selector) {
    const cls = selector.replace(/^\./, "");
    for (const child of this.children) {
      if (child.classes.includes(cls)) return child;
      const found = child.querySelector(selector);
      if (found) return found;
    }
    return null;
  }
  textContent() {
    return [this.text, ...this.children.map((c) => c.textContent())]
      .filter(Boolean)
      .join(" | ");
  }
}

const bookSource = `title: How to Make Latex Clothes
release_date: 2023-07
rating: 7.7
genres: Latex Clothes, Fantasy
overview: a long english overview
author: Latex Repair
pages: 409
publisher: Various / Independent Authors
isbn: 9787533980054`;

const app = {
  workspace: { trigger() {}, openLinkText() {} },
  vault: { getAbstractFileByPath: () => null, adapter: {} },
  metadataCache: { getFirstLinkpathDest: () => null },
};

async function renderBook(settings) {
  const renderer = new CardRendererImpl(app, () => settings);
  const el = new FakeEl("div");
  await renderer.renderCard("book", bookSource, el, { sourcePath: "note.md" });
  return el.textContent();
}

test("renders pages / publisher / isbn for book cards", async () => {
  const text = await renderBook({ cardFields: { book: {} } });
  assert.match(text, /页数/);
  assert.match(text, /409页/);
  assert.match(text, /出版社/);
  assert.match(text, /ISBN/);
});

test("hides fields that are disabled in cardFields", async () => {
  const text = await renderBook({
    cardFields: { book: { isbn: false, publisher: false, overview: false } },
  });
  assert.doesNotMatch(text, /ISBN/);
  assert.doesNotMatch(text, /9787533980054/);
  assert.doesNotMatch(text, /出版社/);
  assert.doesNotMatch(text, /long english overview/);
  assert.match(text, /409页/);
  assert.match(text, /Latex Repair/);
});

test("keeps showing every field when cardFields is missing (old data.json)", async () => {
  const text = await renderBook({});
  assert.match(text, /ISBN/);
  assert.match(text, /出版社/);
  assert.match(text, /409页/);
  assert.match(text, /7.7/);
});
