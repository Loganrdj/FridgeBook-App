// Calls lib/gemini.js and lib/providers/openaiSearch.js directly against the local mock
const root = process.argv[2];
const { generateJson } = require(root + "/lib/gemini");
const { webSearch } = require(root + "/lib/providers/openaiSearch");
const schema = { type: "object", properties: { recipes: { type: "array" } }, required: ["recipes"] };
const ok = (c, m) => { console.log((c ? "PASS " : "FAIL ") + m); if (!c) process.exitCode = 1; };
(async () => {
  const models = ["gemini-3.5-flash-lite", "gemini-3.8-flash"];
  const a = await generateJson({ apiKey: "k1", models, system: "Write recipes", prompt: "Use kimchi", schema });
  ok(a.model === "gemini-3.5-flash-lite" && a.data.recipes.length === 3, `plain call -> model ${a.model}, ${a.data.recipes.length} recipes`);
  await fetch("http://127.0.0.1:9099/_fail/1");
  const b = await generateJson({ apiKey: "k1", models, system: "Write recipes", prompt: "Use kimchi", schema });
  ok(b.model === "gemini-3.8-flash", `503 on first model -> fell back to ${b.model}`);
  await fetch("http://127.0.0.1:9099/_failall/2");
  try { await generateJson({ apiKey: "k1", models, system: "x", prompt: "y", schema }); ok(false, "expected error"); }
  catch (e) { ok(e.status === 503, `both models 503 -> throws ApiError status=${e.status} (${e.constructor.name})`); }
  await fetch("http://127.0.0.1:9099/_bad/1");
  const before = (await (await fetch("http://127.0.0.1:9099/_log")).json()).length;
  try { await generateJson({ apiKey: "k1", models, system: "x", prompt: "y", schema }); ok(false, "expected error"); }
  catch (e) { const after = (await (await fetch("http://127.0.0.1:9099/_log")).json()).length; ok(e.status === 400 && after - before === 1, `400 -> status=${e.status}, no fallback (calls made: ${after - before})`); }
  try { await generateJson({ apiKey: "", models, prompt: "y", schema }); ok(false, "expected"); } catch (e) { ok(e.status === 503, `missing key -> status ${e.status}`); }
  const w = await webSearch("chicken");
  ok(w.text === "Found recipes." && w.citations.length === 2, `openai webSearch -> output_text="${w.text}", citations=${JSON.stringify(w.citations.map(c => c.url))}`);
  delete process.env.OPENAI_API_KEY;
})().catch((e) => { console.log("FAIL unexpected", e.status, e.message); process.exitCode = 1; });
