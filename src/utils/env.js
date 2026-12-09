export function getEnv(key, legacyKey) {
  const metaEnv = import.meta.env || {};
  return metaEnv[key] || (legacyKey ? metaEnv[legacyKey] : '') || '';
}
