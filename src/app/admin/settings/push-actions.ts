"use server";

import { cookies } from "next/headers";
import { requireUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { pushPublicKey, sendDevicePush, subscriptionSchema } from "@/lib/admin-push";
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
  const {endpoint, keys} = subscriptionSchema.parse(input);
  const device = await prisma.adminPushSubscription.upsert({
    where: { endpoint }, create: { endpoint, ...keys, userId: user.id },
    update: { ...keys, userId: user.id }
  });
  (await cookies()).set("giu_push_device", device.id, {
    httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", maxAge: 31536000
  });
}

export async function disableDevice(endpoint: string) {
  const user = await admin();
  await prisma.adminPushSubscription.deleteMany({ where: { userId: user.id, endpoint } });
  (await cookies()).delete("giu_push_device");
}

export async function testDevice(endpoint: string) {
  const user = await admin();
  assertRateLimit(`push-test:${user.id}`, 5);
  const device = await prisma.adminPushSubscription.findFirstOrThrow({ where: { endpoint, userId: user.id } });
  await sendDevicePush(device, { title: "GIU 테스트 알림", body: "이 기기에서 운영 알림을 받을 수 있습니다.", url: "/admin/settings", tag: "giu-test" });
}
