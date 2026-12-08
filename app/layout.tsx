import type { Metadata, Viewport } from "next";
import "./globals.css";

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#0b1020",
};

export const metadata: Metadata = {
  referrer: "no-referrer",
  title: "Sky & Clouds — Watch Together",
  description:
    "Watch videos together in a shared room with synchronized playback, chat and reactions.",
  icons: {
    icon: "/sky-icon.png",
    shortcut: "/sky-icon.png",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className="dark">
      <body className="antialiased">{children}</body>
    </html>
  );
}
