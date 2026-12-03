import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { deleteGame } from "./actions";
import { deletionBlockers, gameListPath } from "./game-deletion";

export default async function DeleteGamePage({ params, searchParams }: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ returnTo?: string }>;
}) {
  if ((await requireUser()).role !== "ADMIN") redirect("/");
  const { id } = await params;
  const returnTo = gameListPath((await searchParams).returnTo);
  const [game, blocked] = await Promise.all([
    prisma.game.findUnique({ where: { id }, select: {
      title: true, _count: { select: { ratings: true, loans: true, loanRequests: true, meetups: true } }
    } }),
    prisma.game.count({ where: { id, ...deletionBlockers(new Date()) } })
  ]);
  if (!game) notFound();
  return <section className="admin-page"><section className="panel delete-panel">
    <h2>게임 삭제</h2>
    <p><strong>{game.title}</strong></p>
    {blocked ? <>
      <p>대여 중이거나 승인 대기 요청 또는 예정 약속이 있는 게임입니다. 관련 건을 처리한 뒤 삭제할 수 있습니다.</p>
      <div className="danger-actions"><Link href="/admin">승인 대기 보기</Link><Link href={returnTo}>목록으로</Link></div>
    </> : <>
      <p>게임과 연결된 평점 {game._count.ratings}건, 대여 {game._count.loans}건, 요청 {game._count.loanRequests}건 및 첨부 사진을 영구 삭제합니다. 과거 약속 {game._count.meetups}건은 게임 연결만 해제하며 운영 로그는 보존합니다.</p>
      <form className="delete-form" action={deleteGame.bind(null, id, game.title, returnTo)}>
        <label>삭제하려면 DELETE를 입력하세요<input name="confirm" required pattern="DELETE" autoComplete="off" /></label>
        <div className="danger-actions"><button className="danger-button">게임 영구 삭제</button><Link className="ghost-link" href={returnTo}>취소</Link></div>
      </form>
    </>}
  </section></section>;
}
