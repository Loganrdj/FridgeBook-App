// Local stand-in for the Gemini and OpenAI HTTP APIs (no real keys, no network).
const http = require("http");
const log = [];
let failNext = 0, failAll = 0, badNext = 0; // number of upcoming flash-lite calls to answer with 503
http.createServer((req, res) => {
  let body = "";
  req.on("data", (c) => (body += c));
  req.on("end", () => {
    const send = (code, obj) => { res.writeHead(code, { "Content-Type": "application/json" }); res.end(JSON.stringify(obj)); };
    if (req.url === "/_log") return send(200, log);
    if (req.url.startsWith("/_failall/")) { failAll = Number(req.url.split("/")[2]); return send(200, { failAll }); }
    if (req.url.startsWith("/_bad/")) { badNext = Number(req.url.split("/")[2]); return send(200, { badNext }); }
    if (req.url.startsWith("/_fail/")) { failNext = Number(req.url.split("/")[2]); return send(200, { failNext }); }
    let j = {}; try { j = JSON.parse(body); } catch (e) {}
    const entry = { method: req.method, url: req.url, key: req.headers["x-goog-api-key"] || req.headers.authorization || null, ua: req.headers["user-agent"] || req.headers["x-goog-api-client"] };
    log.push(entry);
    const gm = req.url.match(/models\/([^:]+):generateContent/);
    if (gm) {
      const model = decodeURIComponent(gm[1]);
      entry.model = model;
      entry.hasSchema = !!(j.generationConfig && j.generationConfig.responseJsonSchema);
      entry.mime = j.generationConfig && j.generationConfig.responseMimeType;
      if (failAll > 0) { failAll--; return send(503, { error: { code: 503, message: "overloaded", status: "UNAVAILABLE" } }); }
      if (badNext > 0) { badNext--; return send(400, { error: { code: 400, message: "bad request", status: "INVALID_ARGUMENT" } }); }
      if (failNext > 0 && model.includes("lite")) { failNext--; return send(503, { error: { code: 503, message: "overloaded", status: "UNAVAILABLE" } }); }
      const sys = JSON.stringify(j.systemInstruction || "");
      const prompt = (j.contents && j.contents[0] && j.contents[0].parts && j.contents[0].parts[0].text) || "";
      let data;
      if (/Receipt lines/.test(prompt)) {
        data = { items: [
          { line: 0, name: "Whole milk", quantity: 1, storage: "fridge", shelf_life_days: 7, confident: true, gluten: "gluten_free", gluten_reason: "Plain milk" },
          { line: 1, name: "Sourdough bread", quantity: 1, storage: "pantry", shelf_life_days: 5, confident: false, gluten: "contains", gluten_reason: "Wheat" }
        ] };
        entry.kind = "receipt";
      } else if (/celiac/i.test(sys)) {
        const lines = prompt.split("\n").filter((l) => /^\d+: /.test(l));
        data = { items: lines.map((l) => ({ index: Number(l.split(":")[0]), status: "may_contain", reason: "Mock: varies by brand" })) };
        entry.kind = "gluten";
      } else if (/Receipt lines/.test(prompt)) {
        data = { items: [
          { line: 0, name: "Whole milk", quantity: 1, storage: "fridge", shelf_life_days: 7, confident: true, gluten: "gluten_free", gluten_reason: "Plain milk" },
          { line: 1, name: "Sourdough bread", quantity: 1, storage: "pantry", shelf_life_days: 5, confident: false, gluten: "contains", gluten_reason: "Wheat" }
        ] };
        entry.kind = "receipt";
      } else {
        const urls = [...prompt.matchAll(/- (https?:\S+)/g)].map((m) => m[1]);
        data = { recipes: [0, 1, 2].map((i) => ({ title: `Mock Chicken Dish ${i + 1}`, description: "A mock recipe.", minutes: 20 + i * 10, servings: 2,
          ingredients: [{ name: "chicken thighs", amount: "1 lb" }, { name: "rice", amount: "1 cup" }], steps: ["Cook it.", "Eat it."],
          source_name: urls[i] ? "Mock Site" : "", source_url: urls[i] || "" })) };
        entry.kind = urls.length ? "recipe-extract" : "recipe-ai";
      }
      return send(200, { candidates: [{ content: { role: "model", parts: [{ text: JSON.stringify(data) }] }, finishReason: "STOP", index: 0 }],
        usageMetadata: { promptTokenCount: 10, candidatesTokenCount: 10, totalTokenCount: 20 }, modelVersion: model });
    }
    if (req.url.endsWith("/responses")) {
      entry.kind = "openai-web"; entry.tools = j.tools; entry.model = j.model;
      return send(200, { id: "resp_mock", object: "response", created_at: 0, status: "completed", model: j.model, output: [
        { type: "web_search_call", id: "ws_1", status: "completed" },
        { type: "message", id: "msg_1", role: "assistant", status: "completed", content: [{ type: "output_text", text: "Found recipes.", annotations: [
          { type: "url_citation", url: "https://example.com/r1", title: "R1", start_index: 0, end_index: 5 },
          { type: "url_citation", url: "https://example.com/r2", title: "R2", start_index: 0, end_index: 5 },
          { type: "url_citation", url: "https://example.com/r1", title: "dup", start_index: 0, end_index: 5 }] }] }],
        usage: { input_tokens: 1, output_tokens: 1, total_tokens: 2 } });
    }
    send(404, { error: "mock: unknown " + req.url });
  });
}).listen(9099, () => console.log("mock AI on 9099"));
