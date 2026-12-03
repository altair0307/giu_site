import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { EventEmitter } from "node:events";
import https from "node:https";
import test from "node:test";
import { generateVAPIDKeys } from "web-push";


test("운영진 기기별 중복 방지, 실패 재시도 및 만료 구독 정리", async (t) => {
  const stub = () => { throw new Error("unexpected DB operation"); };
  const prisma = {
    notificationLog: { createMany: stub, update: stub, updateMany: stub },
    adminPushSubscription: { findMany: stub, deleteMany: stub }
  };
  globalThis.prisma = prisma;
  const { notifyAdmins, subscriptionSchema } = await import("./admin-push.ts");
  const vapid = generateVAPIDKeys();
  process.env.WEB_PUSH_PRIVATE_KEY = vapid.privateKey;
  process.env.WEB_PUSH_PUBLIC_KEY = vapid.publicKey;
  const devices = ["a", "b"].map(id => ({
    id, userId: id, endpoint: `https://fcm.googleapis.com/fcm/send/${id}`,
    p256dh: generateVAPIDKeys().publicKey, auth: randomBytes(16).toString("base64url")
  }));
  const keys = { p256dh: devices[0].p256dh, auth: devices[0].auth };
  assert.ok(subscriptionSchema.safeParse({ endpoint: devices[0].endpoint, keys }).success);
  assert.ok(subscriptionSchema.safeParse({ endpoint: "https://jmt17.google.com/fcm/send/example", keys }).success);
  for (const endpoint of ["https://jmt17.google.com.invalid/push", "https://other.google.com/push", "http://jmt17.google.com/push", "broken", "https://localhost/push", "https://fcm.googleapis.com.invalid/push"]) {
    assert.equal(subscriptionSchema.safeParse({ endpoint, keys }).success, false);
  }

  const records = new Map();
  let pushes = 0;
  let responseCode = 201;
  t.mock.method(prisma.adminPushSubscription, "findMany", ({where}) => {
    assert.deepEqual(where, { user: { role: "ADMIN" } });
    return devices;
  });
  const expired = t.mock.method(prisma.adminPushSubscription, "deleteMany", () => ({ count: 1 }));
  t.mock.method(prisma.notificationLog, "createMany", ({ data }) => {
    if (records.has(data.dedupeKey)) return { count: 0 };
    records.set(data.dedupeKey, data.status);
    return { count: 1 };
  });
  t.mock.method(prisma.notificationLog, "updateMany", ({ where, data }) => {
    if (records.get(where.dedupeKey) !== where.status) return { count: 0 };
    records.set(where.dedupeKey, data.status);
    return { count: 1 };
  });
  t.mock.method(prisma.notificationLog, "update", ({ where, data }) => records.set(where.dedupeKey, data.status));
  t.mock.method(https, "request", (options, callback) => {
    pushes++;
    assert.ok(options.headers.Authorization);
    const request = Object.assign(new EventEmitter(), {
      write: (body) => assert.ok(body.length > 0),
      end: () => {
        const response = Object.assign(new EventEmitter(), { statusCode: responseCode, headers: {} });
        callback(response);
        response.emit("end");
      }
    });
    return request;
  });

  await notifyAdmins("LOAN_BORROWED", "loan", "게임");
  await notifyAdmins("LOAN_BORROWED", "loan", "게임");
  assert.equal(pushes, 2);
  assert.deepEqual([...records.values()], ["SENT", "SENT"]);
  responseCode = 503;
  await notifyAdmins("RETURN_REQUESTED", "request", "게임");
  assert.equal(records.get("web-push:RETURN_REQUESTED-request:a"), "FAILED");
  responseCode = 201;
  await notifyAdmins("RETURN_REQUESTED", "request", "게임");
  assert.equal(records.get("web-push:RETURN_REQUESTED-request:a"), "SENT");
  responseCode = 410;
  await notifyAdmins("RETURN_REQUESTED", "expired", "게임");
  assert.equal(expired.mock.callCount(), 2);
});
