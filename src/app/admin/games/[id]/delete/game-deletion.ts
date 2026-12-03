import type { Prisma } from "@prisma/client";
import { safeInternalPath } from "@/lib/navigation";

export function gameListPath(raw?: string) {
  const path = safeInternalPath(raw, "/admin/games");
  return path.split(/[?#]/, 1)[0] === "/admin/games" ? path : "/admin/games";
}

export function deletionBlockers(now: Date): Prisma.GameWhereInput {
  return {
    OR: [
      { status: "BORROWED" },
      { loans: { some: { status: "ACTIVE" } } },
      { loanRequests: { some: { status: "PENDING" } } },
      { meetups: { some: { startsAt: { gte: now } } } }
    ]
  };
}
