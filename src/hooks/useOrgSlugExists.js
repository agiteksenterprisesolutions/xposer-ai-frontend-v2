// src/hooks/useOrgSlugExists.js
//
// Whether an organization address (/:orgSlug) belongs to a real tenant, from
// GET /organizations/by-slug/{slug} (404 for an unknown one). Used before
// moving a signed-in user off another organization's address: an address that
// exists goes to the same page under their own organization, but an unknown
// one shows "not found" instead of quietly loading their own tenant (XPAI-91).
//
// Only a 404 counts as unknown. Any other failure keeps the old behaviour
// (treated as existing), so a network hiccup never strands someone.
import { useEffect, useState } from 'react';

const cache = new Map(); // slug → Promise<boolean>

const check = (slug) => {
  if (!cache.has(slug)) {
    const apiUrl = import.meta.env.VITE_API_URL;
    const request = fetch(`${apiUrl}/organizations/by-slug/${encodeURIComponent(slug)}`, { headers: { accept: 'application/json' } })
      .then((res) => res.status !== 404)
      .catch(() => {
        cache.delete(slug); // try again next time
        return true;
      });
    cache.set(slug, request);
  }
  return cache.get(slug);
};

/** true / false once known; undefined while checking or when `slug` is empty. */
export function useOrgSlugExists(slug) {
  const [result, setResult] = useState({ slug: null, exists: undefined });

  useEffect(() => {
    if (!slug) return undefined;
    let cancelled = false;
    check(slug).then((exists) => {
      if (!cancelled) setResult({ slug, exists });
    });
    return () => {
      cancelled = true;
    };
  }, [slug]);

  return slug && result.slug === slug ? result.exists : undefined;
}

export default useOrgSlugExists;
