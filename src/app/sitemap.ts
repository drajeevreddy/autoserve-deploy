import type { MetadataRoute } from "next";

// Intentionally empty: this app has no public, indexable pages (see robots.ts).
// The previous sitemap advertised the authenticated app routes, which both
// contradicted the root layout's `index: false` and published the internal URL
// structure of a medical-records system.
export default function sitemap(): MetadataRoute.Sitemap {
  return [];
}
