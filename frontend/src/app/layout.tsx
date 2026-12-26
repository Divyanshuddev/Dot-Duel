import type { Metadata, Viewport } from "next";
import "@fontsource-variable/space-grotesk";
import "@fontsource-variable/jetbrains-mono";
import { ThemeHydrator } from "@/components/ThemeHydrator";
import "./globals.css";

export const metadata: Metadata = {
  title: "Dot Duel — Multiplayer Dots & Boxes",
  description:
    "A retro-futuristic, responsive Dots & Boxes strategy arena supporting 3×3 to 30×30 grids, local multiplayer, four AI difficulties, real-time WebSocket rooms, replay, and leaderboards.",
  applicationName: "Dot Duel",
  icons: {
    icon: "data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'><rect width='32' height='32' rx='8' fill='%2310131C'/><line x1='8' y1='8' x2='24' y2='8' stroke='%235EE0E9' stroke-width='3' stroke-linecap='round'/><line x1='24' y1='8' x2='24' y2='24' stroke='%23FF7D9D' stroke-width='3' stroke-linecap='round'/><rect x='11' y='11' width='10' height='10' rx='2' fill='%235EE0E9' fill-opacity='0.28'/><circle cx='8' cy='8' r='2.8' fill='%23F4F6FC'/><circle cx='24' cy='8' r='2.8' fill='%23F4F6FC'/><circle cx='8' cy='24' r='2.8' fill='%23F4F6FC'/><circle cx='24' cy='24' r='2.8' fill='%23F4F6FC'/></svg>",
  },
};

export const viewport: Viewport = {
  themeColor: "#10131C",
  width: "device-width",
  initialScale: 1,
  maximumScale: 5,
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" data-theme="neon-dark" suppressHydrationWarning>
      <body className="antialiased selection:bg-[var(--accent-p1)] selection:text-[#10131C]">
        <ThemeHydrator />
        {children}
      </body>
    </html>
  );
}
