import type { MetadataRoute } from "next";

// DocCare is an authenticated medical-records system. Every route except the
// auth screens and the patient portal requires a session, and the root layout
// sets `robots: { index: false }`. This file previously allowed crawling and
// pointed crawlers at a sitemap of protected pages - contradictory instructions
// that invited indexing of an EMR. Nothing here should be indexed.
export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: "*",
      disallow: "/",
    },
  };
}
