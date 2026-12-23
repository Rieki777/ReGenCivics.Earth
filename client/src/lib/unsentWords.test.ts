import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  dictationListening,
  hasUnsentWords,
  noteTyping,
  registerUnsentWords,
  resetUnsentWordsForTests,
  watchTypedWords,
  writingFieldFocused,
  writingFieldOf,
} from "./unsentWords";

/**
 * Real typing: the browser's input event is trusted, which jsdom cannot
 * make, so this calls what the trusted event calls.
 */
function typeInto(el: HTMLElement, words: string) {
  if (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement) el.value = words;
  else el.textContent = words;
  noteTyping(el);
}

function add<T extends HTMLElement>(el: T): T {
  document.body.append(el);
  return el;
}

beforeEach(() => {
  resetUnsentWordsForTests();
  watchTypedWords();
});
afterEach(() => {
  document.body.innerHTML = "";
  resetUnsentWordsForTests();
});

describe("hasUnsentWords", () => {
  it("counts a field the person typed in, until it is empty", () => {
    const post = add(document.createElement("textarea"));
    expect(hasUnsentWords()).toBe(false);
    typeInto(post, "Half a forum post");
    expect(hasUnsentWords()).toBe(true);
    post.value = ""; // sent: the form clears it
    expect(hasUnsentWords()).toBe(false);
  });

  // A step, a tab or a preview takes a field off the page and brings it back.
  it("leaves a field out while it is off the page, and counts it again when it is back", () => {
    const step = add(document.createElement("div"));
    const answer = step.appendChild(document.createElement("textarea"));
    typeInto(answer, "Our first season");
    step.remove();
    expect(hasUnsentWords()).toBe(false);
    document.body.append(step);
    expect(hasUnsentWords()).toBe(true);
  });

  it("counts a choice the person made: a select, a box, a date, a chosen file", () => {
    for (const make of [
      () => document.createElement("select"),
      () => Object.assign(document.createElement("input"), { type: "checkbox" }),
      () => Object.assign(document.createElement("input"), { type: "date" }),
    ]) {
      resetUnsentWordsForTests();
      watchTypedWords();
      const field = add(make());
      expect(hasUnsentWords()).toBe(false);
      noteTyping(field);
      expect(hasUnsentWords(), field.outerHTML).toBe(true);
      field.remove();
    }
    const file = add(Object.assign(document.createElement("input"), { type: "file" }));
    noteTyping(file);
    expect(hasUnsentWords()).toBe(false); // nothing chosen yet
  });

  // On a phone the photo picker hides the tab while it is open.
  it("holds while a file picker is open, until a file is chosen", () => {
    const file = add(Object.assign(document.createElement("input"), { type: "file" }));
    file.click();
    expect(hasUnsentWords()).toBe(true);
    file.dispatchEvent(new Event("change", { bubbles: true }));
    expect(hasUnsentWords()).toBe(false);
  });

  it("counts a picture alone in an editor", () => {
    const host = add(document.createElement("div"));
    Object.defineProperty(host, "isContentEditable", { value: true });
    host.append(Object.assign(document.createElement("img"), { src: "/a.webp" }));
    noteTyping(host);
    expect(hasUnsentWords()).toBe(true);
  });

  it("ignores words the app put there", () => {
    const name = add(document.createElement("input"));
    name.value = "Filled from the profile";
    name.dispatchEvent(new Event("input", { bubbles: true })); // not trusted
    expect(hasUnsentWords()).toBe(false);
  });

  it("counts a rich editor, by its editing host", () => {
    const host = add(document.createElement("div"));
    host.contentEditable = "true";
    const p = document.createElement("p");
    host.append(p);
    // jsdom has no isContentEditable; a browser sets it on the host and its children.
    for (const el of [host, p]) Object.defineProperty(el, "isContentEditable", { value: true });
    expect(writingFieldOf(p)).toBe(host);
    typeInto(p, "Words in the editor");
    expect(hasUnsentWords()).toBe(true);
  });

  it("leaves a search box's query out", () => {
    const search = add(document.createElement("input"));
    search.type = "search";
    typeInto(search, "seasons");
    expect(hasUnsentWords()).toBe(false);
    search.focus();
    expect(writingFieldFocused()).toBe(true);
  });

  it("asks the checks pages register, and survives one that throws", () => {
    let drafts = 0;
    registerUnsentWords(() => { throw new Error("broken"); });
    const undo = registerUnsentWords(() => drafts > 0);
    expect(hasUnsentWords()).toBe(false);
    drafts = 1;
    expect(hasUnsentWords()).toBe(true);
    undo();
    expect(hasUnsentWords()).toBe(false);
  });
});

describe("focus and dictation", () => {
  it("knows a focused field from a focused button", () => {
    const button = add(document.createElement("button"));
    button.focus();
    expect(writingFieldFocused()).toBe(false);
    add(document.createElement("textarea")).focus();
    expect(writingFieldFocused()).toBe(true);
  });

  it("sees a listening microphone", () => {
    expect(dictationListening()).toBe(false);
    add(document.createElement("button")).setAttribute("data-listening", "true");
    expect(dictationListening()).toBe(true);
  });
});
