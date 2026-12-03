import type { Metadata } from "next";
import { ProfileView } from "@/components/views/profile";

export const metadata: Metadata = { title: "Профиль" };
export default function Page() { return <ProfileView />; }
