import Link from "next/link";

export default function NotFound() {
  return (
    <main className="grid min-h-screen place-items-center p-6 text-center">
      <div>
        <p className="font-mono text-sm text-muted">404</p>
        <h1 className="mt-2 text-xl font-semibold">Страница не найдена</h1>
        <Link href="/" className="mt-4 inline-block text-info">На главную</Link>
      </div>
    </main>
  );
}
