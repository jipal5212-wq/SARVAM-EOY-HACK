import type { Metadata, Viewport } from "next";
import { JetBrains_Mono, Newsreader, Space_Grotesk } from "next/font/google";
import { ThemeProvider } from "@/components/ThemeContext";
import "./globals.css";

const spaceGrotesk = Space_Grotesk({
  subsets: ["latin"],
  variable: "--font-space-grotesk",
  weight: ["400", "500", "600", "700"],
});

const newsreader = Newsreader({
  subsets: ["latin"],
  variable: "--font-newsreader",
  weight: ["400", "500", "600", "700"],
  style: ["normal", "italic"],
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ["latin"],
  variable: "--font-jetbrains-mono",
  weight: ["400", "500", "600", "700"],
});

export const metadata: Metadata = {
  metadataBase: new URL("https://f-cp.vercel.app"),
  title: {
    default: "F*cp — cp with friends",
    template: "%s · F*cp",
  },
  description:
    "Focused Codeforces practice in C++20, solo or in rooms of up to five, with timed hints and live voice discussion powered by Sarvam AI.",
  openGraph: {
    title: "F*cp — cp with friends",
    description:
      "Practice Codeforces in C++20 solo or with up to five friends. Timed hints, GCC 14.1 test runs, and live Sarvam voice review.",
    url: "https://f-cp.vercel.app",
    siteName: "F*cp",
    type: "website",
    images: [{ url: "/fcp-logo-light.png", width: 1200, height: 400, alt: "F*cp — cp with friends" }],
  },
  twitter: {
    card: "summary_large_image",
    title: "F*cp — cp with friends",
    description:
      "Practice Codeforces in C++20 solo or with up to five friends, with timed Sarvam hints and voice review.",
    images: ["/fcp-logo-light.png"],
  },
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#FAF9F5" },
    { media: "(prefers-color-scheme: dark)", color: "#191816" },
  ],
};

const themeInitScript = `(function(){try{var t=localStorage.getItem('cp-era-theme');if(t==='dark'){document.documentElement.classList.add('dark');}}catch(e){}})();`;

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      className={`${spaceGrotesk.variable} ${newsreader.variable} ${jetbrainsMono.variable}`}
      suppressHydrationWarning
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeInitScript }} />
      </head>
      <body className="min-h-screen font-sans antialiased">
        <ThemeProvider>{children}</ThemeProvider>
      </body>
    </html>
  );
}
