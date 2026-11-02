import "./globals.css";

export const metadata = {
  title: "Scrutiny Board Management System",
  description:
    "Pre-examination question paper submission, moderation and scrutiny management.",
};

export default function RootLayout({ children }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
