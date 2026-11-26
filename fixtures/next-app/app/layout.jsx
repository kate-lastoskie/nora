import "./globals.css";
import { NoraDev } from "../components/NoraDev.jsx";

export const metadata = { title: "next-app" };

export default function RootLayout({ children }) {
  return (
    <html lang="en">
      <body>
        {children}
        {/* Dev-only, the way the README tells people to use it. Kept on for
            `next start` too here, so the production build can be checked. */}
        {process.env.NODE_ENV === "development" || process.env.NORA_IN_PROD ? <NoraDev /> : null}
      </body>
    </html>
  );
}
