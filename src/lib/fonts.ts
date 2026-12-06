import { Fraunces, Inter, Nunito } from "next/font/google";

// Storefront fonts. Loaded by the storefront and by the dashboard (live theme preview).
const sans = Inter({ subsets: ["latin"], variable: "--font-sans-store" });
const serif = Fraunces({ subsets: ["latin"], variable: "--font-serif-store" });
const rounded = Nunito({ subsets: ["latin"], variable: "--font-rounded-store" });

export const storeFontVariables = `${sans.variable} ${serif.variable} ${rounded.variable}`;
