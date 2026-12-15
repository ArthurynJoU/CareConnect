import type { Metadata } from "next";
import "@fontsource-variable/inter";
import "./globals.css";

export const metadata: Metadata = {
  title: "CareConnect",
  description:
    "Arrange volunteer visits, check schedules and share visit reports.",
  icons: { icon: "/favicon.svg" },
};
export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        <noscript>
          <style>{".starting { display: none; }"}</style>
          <p style={{ padding: 20 }}>CareConnect needs JavaScript. Please turn it on in your browser.</p>
        </noscript>
        {children}
      </body>
    </html>
  );
}
