// The welcome card a visitor sees on arrival, and the same starter prompts as chips in
// an empty chat. Each starter is one entry in STARTERS, so new ones (like missions) only
// need a line here. Pressing one sends its prompt to the chat, as if the visitor typed it.

/** Starter prompts: an icon from index.html's sprite, a button label, and what gets sent. */
export const STARTERS = [
  { id: "build", icon: "i-home", label: "Build something", prompt: "Build something new in the cove. You pick what!" },
  { id: "visit", icon: "i-map", label: "Visit a neighbor site", prompt: "Visit one of the neighbor islands and bring me back a souvenir." },
  { id: "away", icon: "i-book", label: "What did you do while I was away?", prompt: "What did you do while I was away?" },
];

const SEEN_KEY = "pic-welcomed";

/** A row of starter buttons. */
export function starterButtons(starters, onPick, className = "starter") {
  return starters.map((s) => {
    const b = document.createElement("button");
    b.type = "button";
    b.className = className;
    b.dataset.starter = s.id;
    b.innerHTML = `<svg class="ic" aria-hidden="true"><use href="#${s.icon}"/></svg><span></span>`;
    b.querySelector("span").textContent = s.label;
    b.addEventListener("click", () => onPick(s));
    return b;
  });
}

export class Welcome {
  /**
   * :param card: The welcome card element (#welcome).
   * :param ask: Sends a prompt to the chat (Hud.ask).
   * :param starters: The starter prompts.
   */
  constructor(card, ask, starters = STARTERS) {
    this.card = card;
    this.ask = ask;
    this.starters = starters;
    const pick = (s) => {
      this.done();
      this.ask(s.prompt);
    };
    card.querySelector(".starters").append(...starterButtons(starters, pick));
    card.querySelector("[data-dismiss]").addEventListener("click", () => {
      this.done();
      document.querySelector("#btn-chat")?.focus();
    });
    card.addEventListener("keydown", (e) => {
      if (e.key === "Escape") this.done();
    });
    this.pick = pick;
    card.hidden = this.seen();
    document.body.classList.toggle("welcoming", !card.hidden);
  }

  seen() {
    try {
      return localStorage.getItem(SEEN_KEY) === "1";
    } catch {
      return false;
    }
  }

  /** Hide the card for good in this browser. */
  done() {
    this.card.hidden = true;
    document.body.classList.remove("welcoming");
    try {
      localStorage.setItem(SEEN_KEY, "1");
    } catch {}
    this.refreshChips?.();
  }

  /**
   * Keep starter chips under the greeting while the chat is empty, and put the card
   * away once the visitor sends anything.
   *
   * :param msgs: The chat's message list (#ns-msgs).
   */
  watchChat(msgs) {
    const refresh = () => {
      const empty = !msgs.querySelector(".ns-msg.user");
      if (!empty && !this.card.hidden) this.done();
      let chips = msgs.querySelector(".chat-starters");
      const want = empty && this.card.hidden;
      if (!want) {
        chips?.remove();
        return;
      }
      if (chips) return;
      chips = document.createElement("div");
      chips.className = "chat-starters";
      chips.setAttribute("role", "group");
      chips.setAttribute("aria-label", "Things to try");
      chips.append(...starterButtons(this.starters, this.pick, "chip"));
      msgs.firstElementChild ? msgs.firstElementChild.after(chips) : msgs.append(chips);
    };
    this.refreshChips = refresh;
    new MutationObserver(refresh).observe(msgs, { childList: true });
    refresh();
  }
}
