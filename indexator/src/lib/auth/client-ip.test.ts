import { describe, expect, it } from "vitest";

import { clientIpFromForwardedFor, UNKNOWN_CLIENT_IP } from "./client-ip";

describe("clientIpFromForwardedFor", () => {
  it("ignores the header when no proxy is trusted, whatever the client sends", () => {
    expect(clientIpFromForwardedFor("203.0.113.9", 0)).toBe(UNKNOWN_CLIENT_IP);
    expect(clientIpFromForwardedFor("10.0.0.1, 203.0.113.9", 0)).toBe(UNKNOWN_CLIENT_IP);
    expect(clientIpFromForwardedFor(null, 0)).toBe(UNKNOWN_CLIENT_IP);
  });

  it("takes the entry the outermost trusted proxy appended, not what the client put first", () => {
    // One proxy: it appended the real peer after the client's invented entries.
    expect(clientIpFromForwardedFor("1.1.1.1, 2.2.2.2, 203.0.113.9", 1)).toBe("203.0.113.9");
    expect(clientIpFromForwardedFor("203.0.113.9", 1)).toBe("203.0.113.9");
    // Two proxies (CDN + load balancer): the CDN wrote the second entry from the right.
    expect(clientIpFromForwardedFor("9.9.9.9, 203.0.113.9, 10.0.0.2", 2)).toBe("203.0.113.9");
  });

  it("rotating the spoofed part never changes the result", () => {
    const seen = new Set(
      Array.from({ length: 20 }, (_, n) =>
        clientIpFromForwardedFor(`198.51.100.${n}, 203.0.113.9`, 1),
      ),
    );
    expect([...seen]).toEqual(["203.0.113.9"]);
  });

  it("answers unknown when the header is shorter than the trusted chain, empty or absurd", () => {
    expect(clientIpFromForwardedFor("203.0.113.9", 2)).toBe(UNKNOWN_CLIENT_IP);
    expect(clientIpFromForwardedFor("", 1)).toBe(UNKNOWN_CLIENT_IP);
    expect(clientIpFromForwardedFor("203.0.113.9, ", 1)).toBe(UNKNOWN_CLIENT_IP);
    expect(clientIpFromForwardedFor("x".repeat(200), 1)).toBe(UNKNOWN_CLIENT_IP);
  });

  it("normalises case so one IPv6 address is one bucket", () => {
    expect(clientIpFromForwardedFor("2001:DB8::1", 1)).toBe("2001:db8::1");
  });
});
