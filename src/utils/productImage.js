export const PRODUCT_IMAGE_FALLBACK =
  "data:image/svg+xml;utf8,%3Csvg xmlns='http://www.w3.org/2000/svg' width='640' height='480' viewBox='0 0 640 480'%3E%3Crect width='640' height='480' rx='24' fill='%23eef4ff'/%3E%3Crect x='220' y='136' width='200' height='152' rx='18' fill='%23ffffff' stroke='%232874f0' stroke-width='4' stroke-opacity='0.35'/%3E%3Ccircle cx='320' cy='212' r='36' fill='%23dbeafe' stroke='%232874f0' stroke-width='4'/%3E%3Ctext x='320' y='342' font-family='Arial,sans-serif' font-size='22' font-weight='700' fill='%232874f0' text-anchor='middle'%3EAxonCart Hardware%3C/text%3E%3C/svg%3E";

/**
 * Swap broken third-party product images to a lightweight local SVG placeholder once.
 */
export function handleProductImageError(event) {
  const img = event?.currentTarget;
  if (!img || img.dataset.fallbackApplied === 'true') return;
  img.dataset.fallbackApplied = 'true';
  img.src = PRODUCT_IMAGE_FALLBACK;
}
