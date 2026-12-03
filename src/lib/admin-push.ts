import { z } from "zod";
import { sendNotification, WebPushError } from "web-push";
import type { AdminPushSubscription, NotificationType } from "@prisma/client";
import { prisma } from "./db";

export const subscriptionSchema = z.object({
  endpoint: z.string().url().max(2048).refine((value) => {
    if (!URL.canParse(value)) return false;
    const url = new URL(value);
    const host = url.hostname;
    return url.protocol === "https:" && !url.port && !url.username && !url.password &&
      (host === "fcm.googleapis.com" || host === "jmt17.google.com" || host === "web.push.apple.com" ||
       host.endsWith(".push.apple.com") || host === "updates.push.services.mozilla.com" ||
       host.endsWith(".notify.windows.com"));
  }),
  keys: z.object({
    p256dh: z.string().regex(/^B[A-Za-z0-9_-]{86}$/),
    auth: z.string().regex(/^[A-Za-z0-9_-]{22}$/)
  })
});

export function pushPublicKey() {
  return process.env.WEB_PUSH_PRIVATE_KEY ? process.env.WEB_PUSH_PUBLIC_KEY ?? "" : "";
}

type Payload = { title: string; body: string; url: string; tag: string };

export class ExpiredPushSubscriptionError extends Error {}

export async function sendDevicePush(device: AdminPushSubscription, payload: Payload) {
  try {
    await sendNotification({
      endpoint: device.endpoint, keys: { p256dh: device.p256dh, auth: device.auth }
    }, JSON.stringify(payload), {
      TTL: 3600,
      timeout: 5000,
      vapidDetails: {
        subject: "https://giusite.site",
        publicKey: pushPublicKey(),
        privateKey: process.env.WEB_PUSH_PRIVATE_KEY ?? ""
      }
    });
  } catch (error) {
    if (error instanceof WebPushError && [404, 410].includes(error.statusCode)) {
      await prisma.adminPushSubscription.deleteMany({ where: { id: device.id, auth: device.auth } });
      throw new ExpiredPushSubscriptionError(`푸시 서비스 응답 ${error.statusCode}`);
    }
    throw new Error(error instanceof WebPushError ? `푸시 서비스 응답 ${error.statusCode}` : "푸시 전송 실패");
  }
}

export async function notifyAdmins(type: Extract<NotificationType, "LOAN_BORROWED" | "RETURN_REQUESTED">, eventId: string, gameTitle: string) {
  if (!pushPublicKey()) return;
  const borrowed = type === "LOAN_BORROWED";
  const payload = {
    title: borrowed ? "대여 완료" : "반납 승인 요청",
    body: borrowed ? `${gameTitle} 대여가 시작되었습니다.` : `${gameTitle} 반납 사진을 확인해 주세요.`,
    url: borrowed ? `/admin/loans?loan=${encodeURIComponent(eventId)}` : `/admin?request=${encodeURIComponent(eventId)}`,
    tag: `${type}-${eventId}`
  };
  try {
    const devices = await prisma.adminPushSubscription.findMany({ where: { user: { role: "ADMIN" } } });
    const results = await Promise.allSettled(devices.map(async (device) => {
      const dedupeKey = `web-push:${payload.tag}:${device.id}`;
      const claim = await prisma.notificationLog.createMany({
        data: { type, channel: "WEB_PUSH", status: "SENDING", dedupeKey, userId: device.userId,
          loanId: borrowed ? eventId : null, loanRequestId: borrowed ? null : eventId,
          title: payload.title, message: payload.body },
        skipDuplicates: true
      });
      if (!claim.count) {
        const retry = await prisma.notificationLog.updateMany({
          where: { dedupeKey, status: "FAILED" }, data: { status: "SENDING" }
        });
        if (!retry.count) return;
      }
      try {
        await sendDevicePush(device, payload);
      } catch (error) {
        await prisma.notificationLog.update({ where: { dedupeKey }, data: {
          status: "FAILED", errorMessage: error instanceof Error ? error.message : "푸시 전송 실패"
        } });
        return;
      }
      await prisma.notificationLog.update({ where: { dedupeKey }, data: { status: "SENT", sentAt: new Date(), errorMessage: null } });
    }));
    if (results.some(result => result.status === "rejected")) console.error("관리자 푸시 발송 기록 실패");
  } catch {
    console.error("관리자 푸시 구독 조회 실패");
  }
}
