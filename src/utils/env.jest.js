export function getEnv(key, legacyKey) {
  const procEnv = typeof process !== 'undefined' && process.env ? process.env : {};
  return procEnv[key] || (legacyKey ? procEnv[legacyKey] : '') || '';
}
