// Canonical envelope captions only. Native LiveKit audio is attached once elsewhere.
export class TranscriptView {
  constructor(container, { maxRows = 32 } = {}) {
    this.container = container;
    this.maxRows = maxRows;
    this.rows = new Map();
  }
  update({ kind, turnId, utteranceId, text, phase = "completed", timestamp = "" }) {
    if (!this.container || !["user", "assistant", "system"].includes(kind)
        || !["started", "updated", "completed", "interrupted", "failed"].includes(phase)
        || typeof text !== "string" || text.length > 2000 || !utteranceId || !turnId) return false;
    const key = `${kind}:${turnId}:${utteranceId}`;
    const follow = this.container.scrollHeight - this.container.scrollTop - this.container.clientHeight < 48;
    let row = this.rows.get(key);
    const terminal = (value) => ["completed", "interrupted", "failed"].includes(value);
    if (row && ((terminal(row.phase) && !terminal(phase)) || timestamp < row.timestamp)) return false;
    if (!row) {
      const document = this.container.ownerDocument;
      const element = document.createElement("div");
      element.className = "transcript-message " + (kind === "user" ? "user-message" : kind === "system" ? "harness-message" : "assistant-message");
      const speaker = document.createElement("span");
      speaker.className = "transcript-speaker";
      speaker.textContent = kind === "user" ? "You" : kind === "assistant" ? "Zara" : "Notice";
      const body = document.createElement("p");
      body.className = "transcript-text";
      body.dir = "auto";
      element.append(speaker, body);
      element.dataset.utteranceId = utteranceId;
      element.dataset.turnId = turnId;
      this.container.querySelector("[data-transcript-empty]")?.remove();
      this.container.append(element);
      row = { element, body };
      this.rows.set(key, row);
      while (this.rows.size > this.maxRows) {
        const oldest = this.rows.keys().next().value;
        this.rows.get(oldest).element.remove();
        this.rows.delete(oldest);
      }
    }
    row.phase = phase;
    row.timestamp = timestamp;
    row.element.dataset.phase = phase;
    row.body.lang = /[\u0600-\u06ff]/.test(text) || phase === "failed" ? "ur" : "en";
    row.body.textContent = phase === "failed"
      ? text ? `${text} (جواب مکمل نہیں ہو سکا)` : 'جواب مکمل نہیں ہو سکا۔'
      : text + (phase === "interrupted" ? " (interrupted)" : "");
    if (follow) this.container.scrollTop = this.container.scrollHeight;
    return true; // textContent update never moves focus or replaces the input form
  }
}
