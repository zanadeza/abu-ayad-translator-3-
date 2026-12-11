let ready = null;
const engines = {};
self.onmessage = async ({ data }) => {
  const { id, type } = data;
  try {
    if (type === "init") {
      ready || (ready = self.FX.init(data.wasm));
      await ready;
      self.postMessage({ id, out: "ok" });
      return;
    }
    if (!ready) throw new Error("engine not initialised");
    await ready;
    if (type === "load") {
      if (!engines[data.dir]) {
        const v = new Uint8Array(data.vocab);
        engines[data.dir] = new self.FX.Translator(new Uint8Array(data.model), v, v, null);
      }
      self.postMessage({ id, out: "ok" });
    } else if (type === "translate") {
      const e = engines[data.dir];
      if (!e) throw new Error("not loaded");
      const out = data.text.split("\n").map((line) => line.trim() ? e.translate_long(line) : "").join("\n");
      self.postMessage({ id, out });
    } else if (type === "ping") {
      self.postMessage({ id, out: JSON.parse(self.FX.segmentSentences(data.text)) });
    }
  } catch (e) {
    self.postMessage({ id, error: String((e == null ? void 0 : e.message) || e) });
  }
};
