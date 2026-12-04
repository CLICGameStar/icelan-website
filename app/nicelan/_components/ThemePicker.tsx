"use client";

import { useEffect, useState } from "react";

const themes = [
  { id: "blue", label: "bleu", color: "#20aed3" },
  { id: "pink", label: "rose", color: "#ff51ce" },
  { id: "green", label: "vert", color: "#b7cf56" },
] as const;

type Theme = (typeof themes)[number]["id"];

function isTheme(value: string | null | undefined): value is Theme {
  return themes.some((theme) => theme.id === value);
}

export default function ThemePicker() {
  const [selectedTheme, setSelectedTheme] = useState<Theme | null>(null);

  useEffect(() => {
    const root = document.documentElement;
    const currentTheme = root.dataset.nicelanTheme;
    if (isTheme(currentTheme)) setSelectedTheme(currentTheme);

    function syncTheme(event: StorageEvent) {
      if (event.key === "nicelan-theme" && isTheme(event.newValue)) {
        root.dataset.nicelanTheme = event.newValue;
        setSelectedTheme(event.newValue);
      }
    }

    window.addEventListener("storage", syncTheme);
    return () => window.removeEventListener("storage", syncTheme);
  }, []);

  function chooseTheme(theme: Theme) {
    document.documentElement.dataset.nicelanTheme = theme;
    setSelectedTheme(theme);
    try {
      localStorage.setItem("nicelan-theme", theme);
    } catch (error) {
      console.error("Could not save NICeLAN theme preference", error);
    }
  }

  return (
    <div className="fixed top-(--gap) right-(--gap) z-50 flex gap-2">
      {themes.map((theme) => (
        <button
          key={theme.id}
          type="button"
          aria-label={`Thème ${theme.label}`}
          aria-pressed={selectedTheme === theme.id}
          title={`Thème ${theme.label}`}
          className="size-3 border border-white/60 hover:scale-125 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2"
          style={{
            backgroundColor: theme.color,
            outlineColor:
              selectedTheme === theme.id ? "var(--color-text)" : undefined,
          }}
          onClick={() => chooseTheme(theme.id)}
        />
      ))}
    </div>
  );
}
