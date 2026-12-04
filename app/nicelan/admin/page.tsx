import { getAdminSession } from "@/lib/nicelan-admin-auth";
import BingoAdmin from "./BingoAdmin";

export const dynamic = "force-dynamic";

export default async function BingoAdminPage() {
  const session = await getAdminSession();
  return (
    <>
      <div className="col-start-4 -col-end-1 self-end">
        <h2>Administration bingo</h2>
      </div>
      <div className="col-start-4 -col-end-1 row-start-2 -row-end-1 flex min-h-0 flex-col overflow-hidden border border-primary shadow-(--shadow-3d-primary)">
        {session ? (
          <>
            <div className="flex shrink-0 items-center justify-between border-b border-primary p-4">
              <p>Connecté·e avec Discord · <code>{session.discord_id}</code></p>
              <form action="/api/nicelan/admin/auth/logout" method="post">
                <button className="button-feedback border border-primary px-3 py-2">
                  Déconnexion
                </button>
              </form>
            </div>
            <BingoAdmin />
          </>
        ) : (
          <div className="p-6">
            <p className="mb-4 text-xl">Connectez-vous avec un compte Discord autorisé pour gérer le bingo, les scores des tournois et les temps des speedruns.</p>
            <a href="/api/nicelan/admin/auth/login" className="inline-block border border-primary px-4 py-3 font-bold">
              Connexion Discord
            </a>
          </div>
        )}
      </div>
    </>
  );
}
