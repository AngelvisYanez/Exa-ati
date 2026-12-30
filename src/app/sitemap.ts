import type { MetadataRoute } from "next";
import { getSiteUrl } from "@/lib/marketing";

export default function sitemap(): MetadataRoute.Sitemap {
  const base = getSiteUrl();

  return [
    {
      url: base,
      changeFrequency: "weekly",
      priority: 1,
    },
    {
      url: `${base}/precios`,
      changeFrequency: "weekly",
      priority: 0.9,
    },
    {
      url: `${base}/agendar-demo`,
      changeFrequency: "weekly",
      priority: 0.8,
    },
    {
      url: `${base}/registro`,
      changeFrequency: "monthly",
      priority: 0.7,
    },
    {
      url: `${base}/comprar`,
      changeFrequency: "monthly",
      priority: 0.8,
    },
    {
      url: `${base}/iniciar-sesion`,
      changeFrequency: "monthly",
      priority: 0.5,
    },
  ];
}
