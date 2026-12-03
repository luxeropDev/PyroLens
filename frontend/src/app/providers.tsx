"use client";
import { Toaster } from "sonner";
import { AuthProvider } from "@/lib/auth";

export function Providers({ children }: { children: React.ReactNode }) {
  return (
    <AuthProvider>
      {children}
      <Toaster position="bottom-right" toastOptions={{ style: { background: "var(--card)", color: "var(--fg)", border: "1px solid var(--line-strong)", whiteSpace: "pre-line" } }} />
    </AuthProvider>
  );
}
