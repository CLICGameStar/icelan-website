import { getAdminSession } from "@/lib/nicelan-admin-auth";
import { Inter } from "next/font/google";
import Link from "next/link";
import AutoRefresh from "./_components/AutoRefresh";
import ThemePicker from "./_components/ThemePicker";
import "./nicelan.css";

const inter = Inter({
  subsets: ["latin"],
});

const themeBootstrap = `(() => {
  const key = "nicelan-theme";
  const themes = ["blue", "pink", "green"];
  let theme;
  try {
    theme = localStorage.getItem(key);
    if (!themes.includes(theme)) {
      theme = themes[Math.floor(Math.random() * themes.length)];
      localStorage.setItem(key, theme);
    }
  } catch (error) {
    console.error("Could not load NICeLAN theme preference", error);
    theme = themes[Math.floor(Math.random() * themes.length)];
  }
  document.documentElement.dataset.nicelanTheme = theme;
})();`;

export default async function NicelanLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const adminSession = await getAdminSession();

  return (
    <html lang="fr" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeBootstrap }} />
      </head>
      <body className={`min-h-screen w-screen ${inter.className} antialiased`}>
        <ThemePicker />
        <div className="h-screen w-screen grid grid-cols-10 grid-rows-8 gap-(--gap) p-(--gap)">
          <div className="col-start-1 col-span-3 self-end">
            <a href="/nicelan">
              <h1>NICeLAN</h1>
            </a>
          </div>
          <div className="relative bg-primary shadow-(--shadow-3d-primary-inverted) col-start-1 col-span-3 row-start-2 -row-end-1 grid grid-rows-subgrid items-end px-(--gap-s)">
            {/*
              <Link href="/nicelan">
                <h3>Classement</h3>
              </Link>
              */}
            <Link href="/nicelan/tournois">
              <h3>Tournois</h3>
            </Link>
            <Link href="/nicelan/speedruns">
              <h3>Speedruns</h3>
            </Link>
            <Link href="/">
              <h3>Retour</h3>
            </Link>
            <div className="absolute bottom-1 left-2 right-2 flex items-center justify-between gap-2 text-xs">
              <Link href="/nicelan/admin" style={{ color: "#0a0a0a" }}>
                Bingo
              </Link>
              {adminSession ? (
                <form action="/api/nicelan/admin/auth/logout" method="post">
                  <button
                    type="submit"
                    className="button-feedback"
                    style={{ color: "#0a0a0a" }}
                  >
                    Déconnexion
                  </button>
                </form>
              ) : (
                <a
                  href="/api/nicelan/admin/auth/login"
                  style={{ color: "#0a0a0a" }}
                >
                  Connexion
                </a>
              )}
            </div>
          </div>
          {children}
          <AutoRefresh />
        </div>
      </body>
    </html>
  );
}
