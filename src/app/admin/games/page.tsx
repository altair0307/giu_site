import Link from "next/link";
import { prisma } from "@/lib/db";

const PAGE_SIZE = 20;

type AdminGamesPageProps = {
  searchParams: Promise<{
    page?: string;
    q?: string;
    category?: string;
    owner?: string;
    loanEnabled?: string;
    gameNotice?: string;
    gameError?: string;
  }>;
};

export default async function AdminGamesPage({ searchParams }: AdminGamesPageProps) {
  const params = await searchParams;
  const q = (params.q ?? "").trim();
  const category = (params.category ?? "").trim();
  const owner = (params.owner ?? "").trim();
  const loanEnabled = params.loanEnabled === "true" || params.loanEnabled === "false" ? params.loanEnabled : "";
  const returnParams = new URLSearchParams();

  if (q) returnParams.set("q", q);
  if (category) returnParams.set("category", category);
  if (owner) returnParams.set("owner", owner);
  if (loanEnabled) returnParams.set("loanEnabled", loanEnabled);

  function pageHref(page: number) {
    const query = new URLSearchParams(returnParams);
    if (page > 1) query.set("page", String(page));
    return `/admin/games${query.size ? `?${query}` : ""}#game-edit`;
  }

  const where = {
    ...(loanEnabled ? { isLoanEnabled: loanEnabled === "true" } : {}),
    ...(q ? { title: { contains: q, mode: "insensitive" as const } } : {}),
    ...(category ? { genre: { contains: category, mode: "insensitive" as const } } : {}),
    ...(owner ? { owner: { contains: owner, mode: "insensitive" as const } } : {})
  };
  const total = await prisma.game.count({ where });
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const requestedPage = Number(params.page);
  const page = Number.isSafeInteger(requestedPage) ? Math.min(totalPages, Math.max(1, requestedPage)) : 1;
  const gameEditReturnTo = pageHref(page);
  const games = await prisma.game.findMany({
    where,
    orderBy: [{ title: "asc" }, { id: "asc" }],
    skip: (page - 1) * PAGE_SIZE,
    take: PAGE_SIZE
  });

  return (
    <section className="admin-page">
      <div className="section-heading" id="game-edit">
        <h2>게임 수정</h2>
        <span>검색 결과 {total}개 · 페이지당 {PAGE_SIZE}개</span>
      </div>
      {params.gameNotice ? <p className="notice success-notice">{params.gameNotice}</p> : null}
      {params.gameError ? <p className="notice error-notice">{params.gameError}</p> : null}
      <form className="filter-bar admin-game-search-bar">
        <input name="q" defaultValue={q} placeholder="게임명 검색" />
        <input name="category" defaultValue={category} placeholder="카테고리(장르) 검색" />
        <input name="owner" defaultValue={owner} placeholder="소유자 검색" />
        <select name="loanEnabled" aria-label="대여 설정" defaultValue={loanEnabled}>
          <option value="">대여 설정 전체</option>
          <option value="true">대여 활성화</option>
          <option value="false">대여 비활성화</option>
        </select>
        <button className="secondary-button">검색</button>
      </form>

      <div className="admin-game-list">
        {games.map((game) => (
          <form action="/admin/games/update" method="post" className="admin-game-row" key={game.id}>
            <input type="hidden" name="id" value={game.id} />
            <input type="hidden" name="returnTo" value={gameEditReturnTo} />
            <label className="admin-game-title">
              게임명
              <input name="title" defaultValue={game.title} required />
            </label>
            <label>
              인원
              <input name="players" defaultValue={game.players ?? ""} />
            </label>
            <label>
              베스트
              <input name="bestPlayers" defaultValue={game.bestPlayers ?? ""} />
            </label>
            <label>
              시간
              <input name="playTime" defaultValue={game.playTime ?? ""} />
            </label>
            <label>
              수량
              <input name="quantity" type="number" min="0" defaultValue={game.quantity ?? ""} />
            </label>
            <label>
              장르
              <input name="genre" defaultValue={game.genre ?? ""} />
            </label>
            <label>
              세부 장르
              <input name="detailGenre" defaultValue={game.detailGenre ?? ""} />
            </label>
            <label>
              소유자
              <input name="owner" defaultValue={game.owner ?? ""} />
            </label>
            <label>
              존재
              <select name="isPresent" defaultValue={game.isPresent === null ? "" : game.isPresent ? "true" : "false"}>
                <option value="">빈칸</option>
                <option value="true">ㅇ</option>
                <option value="false">x</option>
              </select>
            </label>
            <label>
              웨이트
              <input name="weight" defaultValue={game.weight ?? ""} />
            </label>
            <label>
              대여
              <select name="isLoanEnabled" defaultValue={game.isLoanEnabled ? "true" : "false"}>
                <option value="true">활성화</option>
                <option value="false">비활성화</option>
              </select>
            </label>
            <label className="admin-game-info-url">
              정보 사이트
              <input name="infoUrl" type="url" defaultValue={game.infoUrl ?? ""} />
            </label>
            <label className="admin-game-note">
              비고
              <input name="note" defaultValue={game.note ?? ""} />
            </label>
            <div className="row-actions">
              <button className="secondary-button">저장</button>
              <Link className="ghost-link" href={`/admin/games/${game.id}/delete?returnTo=${encodeURIComponent(gameEditReturnTo)}`} aria-label={`${game.title} 삭제`}>삭제</Link>
            </div>
          </form>
        ))}
        {games.length === 0 ? <p className="empty">조건에 맞는 게임이 없습니다.</p> : null}
      </div>
      {totalPages > 1 && (
        <nav className="pager" aria-label="게임 목록 페이지">
          {page > 1 && <Link className="pager-link" href={pageHref(page - 1)}>이전</Link>}
          <span className="pager-status">{page} / {totalPages}</span>
          {page < totalPages && <Link className="pager-link" href={pageHref(page + 1)}>다음</Link>}
        </nav>
      )}
    </section>
  );
}
