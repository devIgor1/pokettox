import type { Metadata } from "next";
import "./globals.css";
import "./site.css";

export const metadata: Metadata = {
  title: "Pokéttox | Leilões de cartas Pokémon no WhatsApp",
  description: "Leilões e venda de cartas Pokémon pelo WhatsApp. Acompanhe os eventos, seus arremates, pagamentos e as cartas guardadas no cofre, e peça o envio quando quiser.",
  icons: {
    icon: "/favicon.svg",
    shortcut: "/favicon.svg",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    // suppressHydrationWarning: the staff area sets data-panel on this element before React loads (app/equipe/panel-theme.tsx).
    <html lang="pt-BR" suppressHydrationWarning>
      {/* suppressHydrationWarning: browser extensions inject attributes here before React loads (e.g. ColorZilla's cz-shortcut-listen). */}
      <body className="antialiased" suppressHydrationWarning>
        {children}
      </body>
    </html>
  );
}
