// Where the site's source lives, set at build time (vite.config.ts) from the GitHub repository that builds it, or
// EOATLAS_REPO_URL; null in a local build, where the page then names LICENSE without a link.

declare const EOATLAS_REPO_URL: string | null;

export const REPO_URL: string | null = EOATLAS_REPO_URL;

declare const EOATLAS_ARCGIS_KEY: string | null;

/** The ArcGIS key the site was built with, or null (layers/arcgis.ts). */
export const ARCGIS_KEY: string | null = EOATLAS_ARCGIS_KEY;
