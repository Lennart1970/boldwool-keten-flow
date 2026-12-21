import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Index editor",
  description: "Add and edit rows in the Boldwool content index.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
