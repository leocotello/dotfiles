/**
 * Where `next.config.ts` sends whole-route prefetches (see the note there). The answer is the
 * framework's own "no such segment" response, an empty 404, which the router treats as "nothing
 * to prefetch" and follows with a normal navigation.
 */
function refuse(): Response {
  return new Response(null, { status: 404, headers: { "Cache-Control": "private, no-store" } });
}

export { refuse as GET, refuse as HEAD };
