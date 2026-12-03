"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { requireUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { createGeneralActivityLog } from "@/lib/activity-log";
import { deletionBlockers, gameListPath } from "./game-deletion";

export async function deleteGame(id: string, title: string, returnTo: string, form: FormData) {
  const actor = await requireUser();
  if (actor.role !== "ADMIN") redirect("/");
  const list = new URL(gameListPath(returnTo), "https://internal.invalid");
  let message = "삭제에 실패했습니다. 목록을 새로고침한 뒤 다시 시도해주세요.";
  let success = false;
  if (z.literal("DELETE").safeParse(form.get("confirm")).success) {
    try {
      success = await prisma.$transaction(async tx => {
        const result = await tx.game.deleteMany({ where: { id, title, NOT: deletionBlockers(new Date()) } });
        if (result.count !== 1) return false;
        await createGeneralActivityLog(tx, {
          category: "GAME", action: "DELETE", actor, target: { type: "GAME", id, name: title },
          message: `${actor.name} 관리자가 ${title} 보드게임을 삭제했습니다.`
        });
        return true;
      }, { isolationLevel: "Serializable" });
      message = success ? `${title} 게임을 삭제했습니다.` : "게임 정보 또는 대여·요청·약속 상태가 변경되었습니다. 목록을 확인해주세요.";
    } catch {
      console.error("관리자 게임 삭제 트랜잭션 실패");
    }
  } else {
    message = "삭제를 확인하려면 DELETE를 입력해주세요.";
  }
  if (success) {
    for (const path of ["/", "/account", "/meetups/new", "/admin", "/admin/games", "/admin/logs"]) revalidatePath(path);
  }
  list.searchParams.delete("gameNotice");
  list.searchParams.delete("gameError");
  list.searchParams.set(success ? "gameNotice" : "gameError", message);
  redirect(list.pathname + list.search + list.hash);
}
