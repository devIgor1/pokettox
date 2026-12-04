import type { Metadata } from "next";
export const metadata: Metadata = { title: "Sua conta | Pokéttox", robots: { index: false, follow: false }, referrer: "no-referrer" };
export default function MemberLayout({ children }: { children: React.ReactNode }) { return children; }
