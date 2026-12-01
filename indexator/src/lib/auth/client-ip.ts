/**
 * Which `X-Forwarded-For` entry may be believed. Pure, so it is testable without a request.
 *
 * Every proxy appends the address it received the request from, so only the last entries were
 * written by infrastructure we run; everything to their left arrived from outside and may be
 * invented. With `trustedHops` proxies in front of the app, the client is the entry
 * `trustedHops` from the right. With none, the whole header is client-supplied (the Node server
 * only fills it in when the client sent nothing), so no address is known.
 */

/** The shared bucket for requests whose address cannot be established. */
export const UNKNOWN_CLIENT_IP = "unknown";

const MAX_ADDRESS_LENGTH = 64;

export function clientIpFromForwardedFor(header: string | null, trustedHops: number): string {
  if (!header || trustedHops < 1) return UNKNOWN_CLIENT_IP;
  const entries = header.split(",").map((entry) => entry.trim());
  const address = entries[entries.length - trustedHops];
  if (!address || address.length > MAX_ADDRESS_LENGTH) return UNKNOWN_CLIENT_IP;
  return address.toLowerCase();
}
