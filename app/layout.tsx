import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "PMS | Project Management Workspace",
  description: "Plan projects, assign work, track delivery, and collaborate across teams.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}