import test from "node:test";
import assert from "node:assert/strict";
import { indexedDB } from "fake-indexeddb";
import { createHandler } from "../netlify/lib/api.mjs";
import { hash } from "../netlify/lib/core.mjs";
import { WinnieSync } from "../public/sync.js";
import { MemoryStore } from "./store.mjs";
const JOIN_FAILED =
  "That code didn't work. Codes last 15 minutes and work once.";
const stores = {
  main: new MemoryStore(),
  legacy: new MemoryStore(),
  photos: new MemoryStore(),
  backup: new MemoryStore(),
};
const api = createHandler(() => stores, { runDispatch: async () => {} });
const call = async (action, { method = "POST", value, session } = {}) => {
  const res = await api(
    new Request(`http://local/.netlify/functions/api?action=${action}`, {
      method,
      headers: session
        ? {
            Authorization: `Bearer ${session.token}`,
            "X-Winnie-Home": session.home,
          }
        : {},
      body: value === undefined ? undefined : JSON.stringify(value),
    }),
  );
  return { status: res.status, data: await res.json() };
};
const secret = (c) => c.repeat(64);
let n = 0;
async function paired() {
  const code = `join-test-home-${++n}`;
  await stores.legacy.setJSON(code, {
    schemaVersion: 3,
    events: [{ id: "old", type: "pee", time: Date.now() - 50000 }],
  });
  const { status, data } = await call("pair", {
    value: {
      code,
      person: "brandon",
      deviceId: `first${n}`,
      secret: secret("a"),
    },
  });
  assert.equal(status, 200);
  assert.equal(data.events.length, 1);
  return data;
}
const joinBody = (code, deviceId, s = secret("k"), person = "kim") => ({
  code,
  person,
  deviceId,
  secret: s,
  name: "Kim's phone",
});

test("invite requires an authenticated device", async () => {
  const session = await paired();
  assert.equal((await call("invite", { value: {} })).status, 401);
  assert.equal(
    (
      await call("invite", {
        value: {},
        session: { ...session, token: `${session.token.split(".")[0]}.bad` },
      })
    ).status,
    401,
  );
  const bad = await api(
    new Request("http://local/.netlify/functions/api?action=invite", {
      method: "POST",
      headers: { origin: "https://evil.example" },
    }),
  );
  assert.equal(bad.status, 403);
});

test("a join code registers a device once, survives a same-device retry, and pair still works", async () => {
  const session = await paired();
  const { status, data: invite } = await call("invite", {
    value: {},
    session,
  });
  assert.equal(status, 200);
  assert.match(invite.code, /^[A-HJKMNP-Z2-9]{4}-[A-HJKMNP-Z2-9]{4}$/);
  assert(invite.expires > Date.now() + 14 * 60000);
  assert(invite.expires <= Date.now() + 15 * 60000);
  // Only a hash of the normalized code is stored.
  const normalized = invite.code.replace("-", "");
  const stored = await stores.main.get(`invite/${hash(normalized)}`);
  assert.equal(stored.home, session.home);
  assert.equal(stored.createdBy, session.token.split(".")[0]);
  assert(!JSON.stringify([...stores.main.rows.keys()]).includes(normalized));

  // Lowercase with spaces is accepted.
  const typed = ` ${normalized.slice(0, 4).toLowerCase()} ${normalized.slice(4).toLowerCase()} `;
  const joined = await call("join", { value: joinBody(typed, "kimphone") });
  assert.equal(joined.status, 200);
  assert.equal(joined.data.home, session.home);
  assert.equal(joined.data.person, "kim");
  assert.equal(joined.data.token, `kimphone.${secret("k")}`);
  assert.equal(joined.data.code, undefined);
  assert.equal(joined.data.events.length, 1);
  assert(joined.data.devices.some((d) => d.id === "kimphone"));

  const snap = await call("snapshot", { method: "GET", session: joined.data });
  assert.equal(snap.status, 200);
  assert.equal(snap.data.events[0].id, "old");

  // The same device retrying (lost response) gets the same session back.
  const retry = await call("join", {
    value: joinBody(invite.code, "kimphone"),
  });
  assert.equal(retry.status, 200);
  assert.equal(retry.data.token, joined.data.token);
  const revision = retry.data.revision;
  assert.equal(revision, joined.data.revision);

  // A different device cannot reuse the code.
  const other = await call("join", {
    value: joinBody(invite.code, "intruder"),
  });
  assert.equal(other.status, 404);
  assert.equal(other.data.error, JOIN_FAILED);
  // Nor can someone reuse the deviceId with a different secret.
  const stolen = await call("join", {
    value: joinBody(invite.code, "kimphone", secret("z")),
  });
  assert.equal(stolen.status, 401);
  const after = await call("snapshot", { method: "GET", session });
  assert(!after.data.devices.some((d) => d.id === "intruder"));

  // The long shared code still pairs existing installs unchanged.
  const again = await call("pair", {
    value: {
      code: `join-test-home-${n}`,
      person: "brandon",
      deviceId: `first${n}`,
      secret: secret("a"),
    },
  });
  assert.equal(again.status, 200);
  assert.equal(again.data.home, session.home);
});

test("expired, unknown and malformed codes fail with plain copy", async () => {
  const session = await paired();
  const { data: invite } = await call("invite", { value: {}, session });
  const key = `invite/${hash(invite.code.replace("-", ""))}`;
  const row = await stores.main.get(key);
  await stores.main.setJSON(key, { ...row, expires: Date.now() - 1 });
  const expired = await call("join", { value: joinBody(invite.code, "late") });
  assert.equal(expired.status, 404);
  assert.equal(expired.data.error, JOIN_FAILED);
  const unknown = await call("join", { value: joinBody("ABCD-EFGH", "x") });
  assert.equal(unknown.status, 404);
  assert.equal(unknown.data.error, JOIN_FAILED);
  for (const code of ["ABCD-EFG0", "short", 12345678, null])
    assert.equal(
      (await call("join", { value: joinBody(code, "x") })).status,
      400,
    );
  const { data: fresh } = await call("invite", { value: {}, session });
  assert.equal(
    (await call("join", { value: joinBody(fresh.code, "x", "short") })).data
      .error,
    "Choose who is using this device.",
  );
  // A rejected request does not use up the code.
  assert.equal(
    (await call("join", { value: joinBody(fresh.code, "kim2") })).status,
    200,
  );
});

test("client join reuses its pending identity after a lost response and never stores the code", async () => {
  const session = await paired();
  const { data: invite } = await call("invite", { value: {}, session });
  const storage = new Map();
  globalThis.localStorage = {
    getItem: (k) => (storage.has(k) ? storage.get(k) : null),
    setItem: (k, v) => storage.set(k, String(v)),
    removeItem: (k) => storage.delete(k),
  };
  Object.defineProperty(globalThis, "navigator", {
    value: { onLine: false },
    configurable: true,
  });
  const s = new WinnieSync();
  s.db = await new Promise((resolve, reject) => {
    const r = indexedDB.open("join-client");
    r.onupgradeneeded = () => {
      r.result.createObjectStore("homes");
      r.result.createObjectStore("photos");
    };
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
  const sent = [];
  let loseResponse = true;
  s.request = async (action, { method, value } = {}) => {
    sent.push(value);
    const result = await call(action, { method, value });
    if (loseResponse) {
      loseResponse = false;
      throw new Error("Network failed");
    }
    if (result.status !== 200) throw new Error(result.data.error);
    return result.data;
  };
  await assert.rejects(s.join(invite.code, "kim", "Kim's phone"), /Network/);
  assert.equal(s.session, null);
  await s.join(invite.code, "kim", "Kim's phone");
  assert.equal(sent[0].deviceId, sent[1].deviceId);
  assert.equal(sent[0].secret, sent[1].secret);
  assert.deepEqual(Object.keys(s.session).sort(), ["home", "person", "token"]);
  assert.equal(s.session.home, session.home);
  assert(![...storage.values()].some((v) => v.includes(invite.code)));
  assert.equal(storage.get("winnie:v4:join"), undefined);
  assert.deepEqual(JSON.parse(storage.get("winnie:v4:session")), s.session);
  assert.equal(s.view().events[0].id, "old");
  assert.equal(s.data.legacy, null);
  s.request = async (action, { method, value } = {}) =>
    (await call(action, { method, value, session: s.session })).data;
  const next = await s.createJoinCode();
  assert.deepEqual(Object.keys(next).sort(), ["code", "expires"]);
  assert.match(next.code, /^[A-HJKMNP-Z2-9]{4}-[A-HJKMNP-Z2-9]{4}$/);
  delete globalThis.localStorage;
});

test("two phones racing for a code cannot both enroll, even if the server loses the first registration",async()=>{
  const session=await paired();
  const {data:invite}=await call("invite",{value:{},session});
  const key="home/"+session.home;
  const write=stores.main.setJSON.bind(stores.main);
  let once=true;
  stores.main.setJSON=async(k,...rest)=>{
    if(k===key&&once){once=false;throw Error("interrupted");}
    return write(k,...rest);
  };
  const first=joinBody(invite.code,"same");
  const attempts=await Promise.all([
    call("join",{value:first}),
    call("join",{value:joinBody(invite.code,"second")}),
  ]);
  stores.main.setJSON=write;
  assert.deepEqual(attempts.map(a=>a.status),[503,404]);
  assert.equal((await call("join",{value:{...first,person:"brandon"}})).status,401);
  assert.equal((await call("join",{value:{...first,secret:secret("d")}})).status,401);
  const retry=await call("join",{value:first});
  assert.equal(retry.status,200);
  assert.equal(retry.data.devices.length,2);
  assert.equal(retry.data.person,"kim");
  const before=(await stores.main.getMetadata(key)).etag;
  assert.equal((await call("join",{value:first})).status,200);
  assert.equal((await stores.main.getMetadata(key)).etag,before);
});

test("removing a phone invalidates unused invitations, access and outstanding notification work",async()=>{
  const session=await paired();
  const {data:invite}=await call("invite",{session});
  const first=joinBody(invite.code,"speaker");
  const {data:partner}=await call("join",{value:first});
  const {data:unused}=await call("invite",{session:partner});
  const subscription={endpoint:"https://web.push.apple.com/example",keys:{p256dh:"A".repeat(87),auth:"B".repeat(22)}};
  assert.equal((await call("subscription",{session:partner,value:{subscription}})).status,200);
  const key="home/"+session.home;
  const doc=await stores.main.get(key);
  doc.jobs.pendingAlert={id:"pendingAlert",recipient:"speaker",status:"pending",leaseId:"old",nextAt:Date.now()};
  await stores.main.setJSON(key,doc);
  const removal={session,value:{deviceId:"speaker"}};
  assert.equal((await call("revoke",removal)).status,200);
  const revoked=await stores.main.get(key);
  assert.equal(revoked.devices.speaker.subscription,undefined);
  assert.equal(revoked.jobs.pendingAlert.status,"cancelled");
  assert.equal(revoked.jobs.pendingAlert.leaseId,undefined);
  assert.equal((await call("join",{value:joinBody(unused.code,"phone2")})).status,404);
  assert.equal((await call("join",{value:first})).status,401);
  assert.equal((await call("snapshot",{method:"GET",session:partner})).status,401);
  assert.equal((await call("revoke",removal)).status,200);
  assert.equal((await stores.main.get(key)).revision,revoked.revision);
});

test("push belongs to only one profile per browser endpoint and duplicate calls are safe",async()=>{
  const session=await paired();
  const {data:invite}=await call("invite",{session});
  const {data:partner}=await call("join",{value:joinBody(invite.code,"other")});
  const subscription={endpoint:"https://fcm.googleapis.com/example",keys:{p256dh:"B".repeat(87),auth:"C".repeat(22)},extra:"not saved"};
  const set=async(who,input=subscription)=>call("subscription",{session:who,value:{subscription:input}});
  assert.equal((await set(session)).status,200);
  assert.equal((await set(partner)).status,200);
  const key="home/"+session.home;
  const d=await stores.main.get(key);
  assert.equal(d.devices[session.token.split(".")[0]].subscription,undefined);
  assert.equal(d.devices.other.subscription.endpoint,subscription.endpoint);
  assert.equal(d.devices.other.subscription.extra,undefined);
  await set(partner);
  assert.equal((await stores.main.get(key)).revision,d.revision);
  assert.equal((await set(partner,{...subscription,endpoint:"https://example.test/no"})).status,400);
  assert.equal((await set(partner,{...subscription,keys:{auth:"bad"}})).status,400);
  assert.equal((await set(partner,null)).status,200);
  assert.equal((await stores.main.get(key)).devices.other.subscription,undefined);
});

test("invalid identities and incomplete actions never change a household",async()=>{
  const session=await paired();
  const key="home/"+session.home;
  const before=await stores.main.getMetadata(key);
  for(const input of [session.token,"Bearer "+session.token+".extra","",null]) {
    const response=await api(new Request("http://local/api?action=snapshot",{
      headers:{"X-Winnie-Home":session.home,Authorization:input},
    }));
    assert.equal(response.status,401);
  }
  for(const payload of [null,[],42]) {
    const value={kind:"profile",protocol:4,operationId:"op",expectedRevision:1,payload};
    assert.equal((await call("command",{session,value})).status,400);
  }
  for(const deviceId of ["__proto__","constructor","toString","no-such-phone"]) {
    assert.ok([400,404].includes((await call("revoke",{session,value:{deviceId}})).status));
  }
  assert.deepEqual(await stores.main.getMetadata(key),before);
});
