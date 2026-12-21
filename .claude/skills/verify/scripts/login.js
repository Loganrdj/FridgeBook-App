// Creates a user + session row (what Passport does after Google sign-in) and prints the cookie
const crypto = require("crypto");
const { Client } = require(process.cwd() + "/node_modules/pg");
(async () => {
  const c = new Client({ connectionString: process.env.DATABASE_URL }); await c.connect();
  const u = await c.query(`INSERT INTO "Users"(name,"googleID","createdAt","updatedAt") VALUES($1,$2,now(),now()) RETURNING id`, [process.argv[2] || "Verify User", "google-" + crypto.randomUUID()]);
  const sid = crypto.randomUUID();
  const sess = { cookie: { originalMaxAge: 86400000, expires: new Date(Date.now() + 86400000), httpOnly: true, path: "/" }, passport: { user: u.rows[0].id } };
  await c.query(`INSERT INTO session(sid,sess,expire) VALUES($1,$2,$3)`, [sid, sess, new Date(Date.now() + 86400000)]);
  const sig = crypto.createHmac("sha256", process.env.SESSION_SECRET).update(sid).digest("base64").replace(/=+$/, "");
  console.log(JSON.stringify({ id: u.rows[0].id, value: encodeURIComponent(`s:${sid}.${sig}`) }));
  await c.end();
})().catch((e) => { console.error(e.message); process.exit(1); });
