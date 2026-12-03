"use client";
import { Moon, Sun } from "lucide-react";
import { useEffect, useState } from "react";
import { Button } from "./ui";

export function ThemeToggle() {
  const [light, setLight] = useState(false);
  useEffect(() => { setLight(document.documentElement.dataset.theme === "light"); }, []);
  const toggle = () => {
    const next = !light;
    setLight(next);
    document.documentElement.dataset.theme = next ? "light" : "dark";
    try { localStorage.setItem("mm-theme", next ? "light" : "dark"); } catch { /* хранилище недоступно */ }
  };
  return (
    <Button variant="ghost" size="icon" onClick={toggle} aria-label={light ? "Тёмная тема" : "Светлая тема"}>
      {light ? <Moon className="size-4" /> : <Sun className="size-4" />}
    </Button>
  );
}
