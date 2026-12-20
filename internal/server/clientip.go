package server

import (
	"net"
	"net/http"
	"net/netip"
	"strings"

	"github.com/rom/YaY/internal/config"
)

// clientIPResolver finds the real client address of a request.
//
// The TCP peer is the client unless it is a trusted proxy. For a trusted
// peer, X-Forwarded-For is walked from right (nearest hop) to left, skipping
// further trusted proxies; the first untrusted address is the client. With
// trustAll (-trust-proxy-headers) every peer counts as a proxy and the
// left-most address wins. Addresses that do not parse end the walk, so a
// forged header can never yield an address that the trusted chain did not
// report.
type clientIPResolver struct {
	trusted  []netip.Prefix
	trustAll bool
}

func newClientIPResolver(cidrs config.CIDRList, trustAll bool) (*clientIPResolver, error) {
	p, err := cidrs.Prefixes()
	if err != nil {
		return nil, err
	}
	return &clientIPResolver{trusted: p, trustAll: trustAll}, nil
}

func (c *clientIPResolver) isTrusted(a netip.Addr) bool {
	if c.trustAll {
		return true
	}
	for _, p := range c.trusted {
		if p.Contains(a) {
			return true
		}
	}
	return false
}

// ClientIP returns the client address as a string.
func (c *clientIPResolver) ClientIP(r *http.Request) string {
	peer := parseAddr(r.RemoteAddr)
	if !peer.IsValid() {
		return r.RemoteAddr
	}
	if !c.isTrusted(peer) {
		return peer.String()
	}
	hops := forwardedFor(r)
	client := peer
	for i := len(hops) - 1; i >= 0; i-- {
		a, err := netip.ParseAddr(hops[i])
		if err != nil {
			break
		}
		client = a.Unmap()
		if !c.isTrusted(client) || (c.trustAll && i == 0) {
			break
		}
	}
	return client.String()
}

// ForwardedHTTPS reports whether a trusted reverse proxy says the client
// connected over HTTPS (X-Forwarded-Proto: https).
func (c *clientIPResolver) ForwardedHTTPS(r *http.Request) bool {
	peer := parseAddr(r.RemoteAddr)
	if !peer.IsValid() || !c.isTrusted(peer) {
		return false
	}
	proto, _, _ := strings.Cut(r.Header.Get("X-Forwarded-Proto"), ",")
	return strings.EqualFold(strings.TrimSpace(proto), "https")
}

func forwardedFor(r *http.Request) []string {
	var out []string
	for _, v := range r.Header.Values("X-Forwarded-For") {
		for _, p := range strings.Split(v, ",") {
			if p = strings.TrimSpace(p); p != "" {
				out = append(out, strings.Trim(p, "[]"))
			}
		}
	}
	return out
}

func parseAddr(remote string) netip.Addr {
	host := remote
	if h, _, err := net.SplitHostPort(remote); err == nil {
		host = h
	}
	a, err := netip.ParseAddr(host)
	if err != nil {
		return netip.Addr{}
	}
	return a.Unmap()
}
