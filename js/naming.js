// Shows the visitor's name for Pic everywhere on the page: buttons, dialogs, the journal,
// the atlas and the chat panel, including text the chat runtime adds later.
//
// It swaps the word "Pic" in visible text and in labels (aria-label, title, placeholder,
// alt), and remembers the original, so naming him back to Pic restores every label.
// It leaves alone what the visitor typed (their own chat messages and form fields), the
// developer views, and the "Your seal" dialog, which talks about the name "Pic" itself.

const WORD = /\bPic\b/g;
const HAS = /\bPic\b/;
const ATTRS = ["aria-label", "title", "placeholder", "alt", "data-text"];
const SKIP = "script, style, textarea, input, pre, code, canvas, svg, #pic-dialog, .ns-msg.user, [data-keep-name]";

/**
 * Swap "Pic" for a name in one string.
 *
 * :param text: The original text.
 * :param name: The visitor's name for Pic.
 * :return: The text to show.
 */
export function withName(text, name) {
  return !name || name === "Pic" ? text : text.replace(WORD, () => name);
}

export class NameLabels {
  /**
   * :param root: The element to keep up to date (document.body).
   * :param getName: Returns the current name ("Pic" by default).
   */
  constructor(root, getName) {
    this.root = root;
    this.getName = getName;
    /** node -> {orig, shown}; for elements, attribute name -> {orig, shown}. */
    this.texts = new WeakMap();
    this.attrs = new WeakMap();
    this.observer = new MutationObserver((list) => this.onMutations(list));
    this.observer.observe(root, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ATTRS });
    this.refresh();
  }

  /** Re-label the whole page, after the name changes. */
  refresh() {
    this.walk(this.root);
  }

  onMutations(list) {
    for (const m of list) {
      if (m.type === "characterData") this.fixText(m.target);
      else if (m.type === "attributes") this.fixAttr(m.target, m.attributeName);
      else for (const n of m.addedNodes) this.walk(n);
    }
  }

  skipped(el) {
    return !el || !!el.closest(SKIP);
  }

  walk(node) {
    if (node.nodeType === Node.TEXT_NODE) return this.fixText(node);
    if (node.nodeType !== Node.ELEMENT_NODE || this.skipped(node)) return;
    for (const a of ATTRS) if (node.hasAttribute(a)) this.fixAttr(node, a);
    for (const el of node.querySelectorAll("*")) {
      if (this.skipped(el)) continue;
      for (const a of ATTRS) if (el.hasAttribute(a)) this.fixAttr(el, a);
    }
    const walker = document.createTreeWalker(node, NodeFilter.SHOW_TEXT);
    for (let t = walker.nextNode(); t; t = walker.nextNode()) this.fixText(t);
  }

  /** Work out the original from what is shown now, so text the app rewrites is picked up. */
  next(rec, current) {
    const orig = rec && rec.shown === current ? rec.orig : current;
    return { orig, shown: withName(orig, this.getName()) };
  }

  fixText(node) {
    if (this.skipped(node.parentElement)) return;
    const current = node.nodeValue;
    const rec = this.next(this.texts.get(node), current);
    if (rec.orig === rec.shown && !HAS.test(rec.orig)) {
      this.texts.delete(node);
      return;
    }
    this.texts.set(node, rec);
    if (current !== rec.shown) node.nodeValue = rec.shown;
  }

  fixAttr(el, attr) {
    if (this.skipped(el)) return;
    const current = el.getAttribute(attr);
    if (current == null) return;
    let map = this.attrs.get(el);
    const rec = this.next(map?.[attr], current);
    if (rec.orig === rec.shown && !HAS.test(rec.orig)) return;
    if (!map) this.attrs.set(el, (map = {}));
    map[attr] = rec;
    if (current !== rec.shown) el.setAttribute(attr, rec.shown);
  }
}
