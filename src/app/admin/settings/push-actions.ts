"use server";

import { cookies } from "next/headers";
import { requireUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { ExpiredPushSubscriptionError, pushPublicKey, sendDevicePush, subscriptionSchema } from "@/lib/admin-push";
import { assertRateLimit } from "@/lib/rate-limit";

async function admin() {
  const user = await requireUser();
  if (user.role !== "ADMIN") throw new Error("관리자만 사용할 수 있습니다.");
  return user;
}

export async function deviceEnabled(endpoint: string) {
  const user = await admin();
  return !!await prisma.adminPushSubscription.findFirst({ where: { endpoint, userId: user.id }, select: { id: true } });
}

export async function enableDevice(input: unknown) {
  const user = await admin();
  assertRateLimit(`push-register:${user.id}`, 15);
  if (!pushPublicKey()) throw new Error("웹 푸시 키 설정이 필요합니다.");
  const parsed = subscriptionSchema.safeParse(input);
  if (!parsed.success) {
    const value = input && typeof input === "object" && "endpoint" in input ? input.endpoint : null;
    const url = typeof value === "string" && URL.canParse(value) ? new URL(value) : null;
    if (url && parsed.error.issues.some(issue => issue.path[0] === "endpoint")) {
      console.warn("[admin-push] unsupported endpoint host", url.hostname);
      return { error: `기기 등록이 중단되었습니다. GIU에서 확인이 필요한 푸시 서버입니다 (${url.hostname}).` };
    }
    return { error: "기기 구독 정보를 읽지 못했습니다. 브라우저에서 GIU 알림 권한을 다시 설정해주세요." };
  }
  const { endpoint, keys } = parsed.data;
  const device = await prisma.adminPushSubscription.upsert({
    where: { endpoint }, create: { endpoint, ...keys, userId: user.id },
    update: { ...keys, userId: user.id }
  });
  (await cookies()).set("giu_push_device", device.id, {
    httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", maxAge: 31536000
  });
  return { error: null };
}

export async function disableDevice(endpoint: string) {
  const user = await admin();
  await prisma.adminPushSubscription.deleteMany({ where: { userId: user.id, endpoint } });
  (await cookies()).delete("giu_push_device");
}

export async function testDevice(endpoint: string) {
  const user = await admin();
  assertRateLimit(`push-test:${user.id}`, 5);
  const device = await prisma.adminPushSubscription.findFirst({ where: { endpoint, userId: user.id } });
  if (!device) return { status: "expired" } as const;
  try {
    const tag = `giu-test-${crypto.randomUUID()}`;
    await sendDevicePush(device, { title: "GIU 테스트 알림", body: "이 기기에서 운영 알림을 받을 수 있습니다.", url: "/admin/settings", tag });
    return { status: "accepted", tag } as const;
  } catch (error) {
    if (error instanceof ExpiredPushSubscriptionError) return { status: "expired" } as const;
    throw error;
  }
}
