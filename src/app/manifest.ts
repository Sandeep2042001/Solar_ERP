import type { MetadataRoute } from "next";

// Makes the app installable as a PWA (Add to Home Screen on phones).
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Padmanaabh Solar ERP",
    short_name: "Padmanaabh",
    description: "Leads, surveys, projects, subsidy and payments for a solar EPC business",
    start_url: "/",
    display: "standalone",
    background_color: "#FFFFFF",
    theme_color: "#0B1F3A",
    icons: [
      { src: "/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
