import type { Metadata } from "next";
import type { ReactNode } from "react";
import { site } from "@/content/load";
import { enabledPlugins } from "@/plugins";
import { MotionObserver } from "@/components/motion-observer";
import { EditBridge } from "@/components/edit-bridge";
import theme from "@/theme/theme.json";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: site.meta.name, template: `%s · ${site.meta.name}` },
  description: site.meta.description,
};

export default function RootLayout({ children }: { children: ReactNode }) {
  // Plugin providers wrap the page, first enabled = outermost.
  const wrapped = enabledPlugins(site.plugins).reduceRight<ReactNode>(
    (acc, p) => (p.Provider ? <p.Provider>{acc}</p.Provider> : acc),
    children,
  );
  return (
    <html lang={site.meta.language}>
      <head>
        {theme.fontHrefs.length > 0 && <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="" />}
        {theme.fontHrefs.map((href) => <link key={href} rel="stylesheet" href={href} />)}
      </head>
      <body>
        {wrapped}
        <MotionObserver />
        {process.env.NEXT_PUBLIC_STUDIO_EDIT === "1" && <EditBridge />}
      </body>
    </html>
  );
}
