import type { Metadata } from "next";
import { SiteDetailView } from "@/components/views/site-detail";

export const metadata: Metadata = { title: "Карточка объекта" };
export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  return <SiteDetailView id={encodeURIComponent((await params).id)} />;
}
