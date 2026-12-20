package server

import (
	"bytes"
	"compress/gzip"
	"crypto/ecdsa"
	"crypto/elliptic"
	"crypto/rand"
	"crypto/tls"
	"crypto/x509"
	"crypto/x509/pkix"
	"encoding/json"
	"encoding/pem"
	"io"
	"log/slog"
	"math/big"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"testing/fstest"
	"time"

	"github.com/rom/YaY/internal/config"
	"github.com/rom/YaY/internal/scores"
)

var testWeb = fstest.MapFS{
	"index.html":                   {Data: []byte("<!DOCTYPE html><title>YaY</title>")},
	"js/main.js":                   {Data: []byte(strings.Repeat("console.log('yatzy');\n", 100))},
	"js/engine/rules.test.mjs":     {Data: []byte("test")},
	"css/main.css":                 {Data: []byte("body{}")},
	"img/favicon.svg":              {Data: []byte("<svg/>")},
	"manifest.webmanifest":         {Data: []byte("{}")},
	"i18n/sv.json":                 {Data: []byte(`{"hello":"hej"}`)},
	".hidden":                      {Data: []byte("secret")},
	"vendor/three.module.min.wasm": {Data: []byte("\x00asm")},
}

func newTestServer(t *testing.T, mod func(c *config.Config)) (*Server, http.Handler) {
	t.Helper()
	cfg := config.Defaults()
	cfg.DataDir = t.TempDir()
	if mod != nil {
		mod(cfg)
	}
	log := slog.New(slog.NewTextHandler(io.Discard, nil))
	store, err := scores.Open(cfg.DataDir, scores.Options{MaxNameLength: cfg.MaxNameLength, MaxEntries: cfg.MaxEntries, Caps: cfg.ScoreCaps, Log: log})
	if err != nil {
		t.Fatal(err)
	}
	s, err := New(cfg, store, testWeb, true, "test", log)
	if err != nil {
		t.Fatal(err)
	}
	return s, s.Handler()
}

func do(h http.Handler, method, target string, body string, hdr map[string]string) *httptest.ResponseRecorder {
	var r io.Reader
	if body != "" {
		r = strings.NewReader(body)
	}
	req := httptest.NewRequest(method, target, r)
	for k, v := range hdr {
		req.Header.Set(k, v)
	}
	w := httptest.NewRecorder()
	h.ServeHTTP(w, req)
	return w
}

var jsonHdr = map[string]string{"Content-Type": "application/json"}

const goodScore = `{"name":"Ana","score":300,"difficulty":"hard","ruleset":"yatzy","mode":"campaign","level":2,"rounds":15,"yatzies":1}`

func TestHealthAndHeaders(t *testing.T) {
	_, h := newTestServer(t, func(c *config.Config) { c.FrameAncestors = "'self' https://arcade.example" })
	w := do(h, "GET", "/healthz", "", nil)
	if w.Code != 200 || w.Body.String() != "ok\n" {
		t.Fatalf("%d %q", w.Code, w.Body)
	}
	hd := w.Header()
	csp := hd.Get("Content-Security-Policy")
	for _, want := range []string{"default-src 'self'", "script-src 'self'", "object-src 'none'", "base-uri 'none'",
		"frame-ancestors 'self' https://arcade.example", "worker-src 'self' blob:", "style-src 'self';"} {
		if !strings.Contains(csp, want) {
			t.Errorf("CSP lacks %q: %s", want, csp)
		}
	}
	if hd.Get("X-Frame-Options") != "" {
		t.Error("X-Frame-Options must not be sent (the launcher frames the game)")
	}
	if hd.Get("X-Content-Type-Options") != "nosniff" || hd.Get("Referrer-Policy") != "no-referrer" ||
		hd.Get("Cross-Origin-Resource-Policy") != "same-origin" || !strings.Contains(hd.Get("Permissions-Policy"), "gamepad=(self)") {
		t.Errorf("security headers: %v", hd)
	}
	if hd.Get("Strict-Transport-Security") != "" {
		t.Error("no HSTS over plain HTTP")
	}
	if w := do(h, "HEAD", "/healthz", "", nil); w.Code != 200 {
		t.Errorf("HEAD /healthz: %d", w.Code)
	}
}

func TestClientConfig(t *testing.T) {
	_, h := newTestServer(t, func(c *config.Config) { c.Lang = "sv"; c.View = "2d"; c.MusicVolume = 33; c.Demo = true })
	w := do(h, "GET", "/api/config", "", nil)
	var cc map[string]any
	if err := json.Unmarshal(w.Body.Bytes(), &cc); err != nil {
		t.Fatal(err)
	}
	for k, v := range map[string]any{"lang": "sv", "view": "2d", "musicVolume": 33.0, "version": "test",
		"difficulty": "normal", "ruleset": "yatzy", "theme": "classic", "demo": true,
		"attractSeconds": 60.0, "sfxVolume": 80.0, "arcadeMode": "auto", "maxNameLength": 16.0} {
		if cc[k] != v {
			t.Errorf("%s = %v, want %v", k, cc[k], v)
		}
	}
	if caps, _ := cc["scoreCaps"].(map[string]any); caps["maxi"] != 649.0 || caps["generala"] != 370.0 {
		t.Errorf("scoreCaps: %v", cc["scoreCaps"])
	}
	if w.Header().Get("Cache-Control") != "no-store" {
		t.Error("API responses must not be cached")
	}
}

func TestScoresFlow(t *testing.T) {
	_, h := newTestServer(t, nil)
	w := do(h, "GET", "/api/scores?difficulty=all", "", nil)
	if w.Code != 200 || !strings.Contains(w.Body.String(), `"entries":[]`) {
		t.Fatalf("empty list: %d %s", w.Code, w.Body)
	}
	w = do(h, "POST", "/api/scores", goodScore, map[string]string{"Content-Type": "application/json; charset=utf-8",
		"Origin": "http://example.com", "Sec-Fetch-Site": "same-origin"})
	if w.Code != 200 {
		t.Fatalf("submit: %d %s", w.Code, w.Body)
	}
	var res SubmitResponse
	if err := json.Unmarshal(w.Body.Bytes(), &res); err != nil {
		t.Fatal(err)
	}
	if !res.Accepted || res.Rank != 1 || res.RankAll != 1 || res.Entry == nil || res.Entry.Name != "Ana" || res.Entry.Date == "" {
		t.Fatalf("%+v", res)
	}
	quick := `{"name":"Bo","score":250,"difficulty":"easy","ruleset":"maxi","mode":"quick","level":0}`
	if w := do(h, "POST", "/api/scores", quick, jsonHdr); w.Code != 200 {
		t.Fatalf("quick: %d %s", w.Code, w.Body)
	}
	for q, want := range map[string]int{
		"": 2, "?difficulty=all": 2, "?difficulty=hard": 1, "?difficulty=easy": 1, "?difficulty=insane": 0,
		"?ruleset=maxi": 1, "?ruleset=all&mode=campaign": 1, "?mode=quick&difficulty=easy&ruleset=maxi": 1,
		"?mode=quick&ruleset=yatzy": 0, "?limit=1": 1,
	} {
		w = do(h, "GET", "/api/scores"+q, "", nil)
		var sr ScoresResponse
		if err := json.Unmarshal(w.Body.Bytes(), &sr); err != nil || w.Code != 200 {
			t.Fatalf("%s: %d %s", q, w.Code, w.Body)
		}
		if len(sr.Entries) != want {
			t.Errorf("%s: %d entries, want %d: %s", q, len(sr.Entries), want, w.Body)
		}
	}
	w = do(h, "GET", "/api/scores?difficulty=all", "", nil)
	var sr ScoresResponse
	_ = json.Unmarshal(w.Body.Bytes(), &sr)
	if sr.Entries[0].Score != 300 || sr.Entries[1].Score != 250 || sr.Entries[0].Difficulty != "hard" {
		t.Errorf("order: %s", w.Body)
	}
	for _, q := range []string{"?difficulty=bogus", "?ruleset=poker", "?mode=demo", "?limit=0", "?limit=x", "?limit=1000"} {
		if w := do(h, "GET", "/api/scores"+q, "", nil); w.Code != 400 {
			t.Errorf("%s: %d", q, w.Code)
		}
	}
}

func TestScoreRejections(t *testing.T) {
	_, h := newTestServer(t, func(c *config.Config) { c.RateLimit = 0 })
	cases := []struct {
		name   string
		body   string
		hdr    map[string]string
		status int
	}{
		{"cross origin", goodScore, map[string]string{"Content-Type": "application/json", "Origin": "https://evil.example"}, 403},
		{"null origin", goodScore, map[string]string{"Content-Type": "application/json", "Origin": "null"}, 403},
		{"cross site", goodScore, map[string]string{"Content-Type": "application/json", "Sec-Fetch-Site": "cross-site"}, 403},
		{"form post", goodScore, map[string]string{"Content-Type": "application/x-www-form-urlencoded"}, 415},
		{"no content type", goodScore, nil, 415},
		{"malformed", `{"name":`, jsonHdr, 400},
		{"trailing", goodScore + `{}`, jsonHdr, 400},
		{"float score", strings.Replace(goodScore, "300", "50.5", 1), jsonHdr, 400},
		{"above cap", strings.Replace(goodScore, "300", "375", 1), jsonHdr, 400},
		{"negative", strings.Replace(goodScore, "300", "-1", 1), jsonHdr, 400},
		{"bad ruleset", strings.Replace(goodScore, `"yatzy"`, `"poker"`, 1), jsonHdr, 400},
		{"bad difficulty", strings.Replace(goodScore, `"hard"`, `"medium"`, 1), jsonHdr, 400},
		{"demo mode", strings.Replace(goodScore, `"campaign"`, `"demo"`, 1), jsonHdr, 400},
		{"level 41", strings.Replace(goodScore, `"level":2`, `"level":41`, 1), jsonHdr, 400},
		{"campaign level 0", strings.Replace(goodScore, `"level":2`, `"level":0`, 1), jsonHdr, 400},
		{"empty name", strings.Replace(goodScore, `"Ana"`, `" \u200b<>"`, 1), jsonHdr, 400},
		{"too large", `{"name":"` + strings.Repeat("x", 5000) + `"}`, jsonHdr, 413},
	}
	for _, tc := range cases {
		w := do(h, "POST", "/api/scores", tc.body, tc.hdr)
		if w.Code != tc.status {
			t.Errorf("%s: status %d, want %d (%s)", tc.name, w.Code, tc.status, w.Body)
		}
		if !strings.Contains(w.Body.String(), `"accepted":false`) {
			t.Errorf("%s: body %s", tc.name, w.Body)
		}
	}
	// a non-browser client (no Origin, no Sec-Fetch-*) is allowed
	if w := do(h, "POST", "/api/scores", goodScore, jsonHdr); w.Code != 200 {
		t.Errorf("plain client: %d %s", w.Code, w.Body)
	}
}

func TestRateLimitUsesForwardedFor(t *testing.T) {
	_, h := newTestServer(t, func(c *config.Config) {
		c.RateLimit = 2
		_ = c.TrustedProxies.Set("192.0.2.0/24") // httptest's RemoteAddr is 192.0.2.1
	})
	post := func(xff string) int {
		return do(h, "POST", "/api/scores", goodScore, map[string]string{"Content-Type": "application/json", "X-Forwarded-For": xff}).Code
	}
	if post("203.0.113.5") != 200 || post("203.0.113.5") != 200 {
		t.Fatal("first two must pass")
	}
	if c := post("203.0.113.5"); c != 429 {
		t.Fatalf("third must be limited, got %d", c)
	}
	if c := post("203.0.113.6"); c != 200 {
		t.Fatalf("other client must pass, got %d", c)
	}
}

func TestClientIP(t *testing.T) {
	mk := func(remote string, xff ...string) *http.Request {
		r := httptest.NewRequest("GET", "/", nil)
		r.RemoteAddr = remote
		for _, x := range xff {
			r.Header.Add("X-Forwarded-For", x)
		}
		return r
	}
	trusted, _ := newClientIPResolver(config.CIDRList{"127.0.0.1/32", "::1/128", "10.0.0.0/8"}, false)
	all, _ := newClientIPResolver(nil, true)
	none, _ := newClientIPResolver(nil, false)
	cases := []struct {
		res  *clientIPResolver
		req  *http.Request
		want string
	}{
		{none, mk("198.51.100.7:1234", "1.2.3.4"), "198.51.100.7"},               // header ignored
		{trusted, mk("198.51.100.7:1234", "1.2.3.4"), "198.51.100.7"},            // untrusted peer
		{trusted, mk("127.0.0.1:1234", "1.2.3.4"), "1.2.3.4"},                    // via launcher
		{trusted, mk("127.0.0.1:1234", "6.6.6.6, 1.2.3.4, 10.0.0.2"), "1.2.3.4"}, // spoofed left part skipped
		{trusted, mk("[::1]:1234", "2001:db8::1"), "2001:db8::1"},
		{trusted, mk("127.0.0.1:1234", "junk"), "127.0.0.1"},
		{trusted, mk("127.0.0.1:1234"), "127.0.0.1"},
		{all, mk("198.51.100.7:1", "6.6.6.6", "1.2.3.4"), "6.6.6.6"},
		{trusted, mk("[::ffff:127.0.0.1]:1", "1.2.3.4"), "1.2.3.4"},
	}
	for i, tc := range cases {
		if got := tc.res.ClientIP(tc.req); got != tc.want {
			t.Errorf("case %d: %s, want %s", i, got, tc.want)
		}
	}
}

func TestRateLimiter(t *testing.T) {
	l := newRateLimiter(3, time.Minute)
	now := time.Unix(1000, 0)
	l.now = func() time.Time { return now }
	for i := 0; i < 3; i++ {
		if !l.Allow("a") {
			t.Fatal("burst must pass")
		}
	}
	if l.Allow("a") {
		t.Fatal("4th must fail")
	}
	now = now.Add(20 * time.Second) // one token refilled
	if !l.Allow("a") || l.Allow("a") {
		t.Fatal("refill")
	}
	if !newRateLimiter(0, time.Minute).Allow("x") {
		t.Fatal("0 = unlimited")
	}
}

func TestStatic(t *testing.T) {
	_, h := newTestServer(t, nil)
	w := do(h, "GET", "/", "", nil)
	if w.Code != 200 || w.Header().Get("Cache-Control") != "no-cache" || !strings.HasPrefix(w.Header().Get("Content-Type"), "text/html") {
		t.Fatalf("index: %d %v", w.Code, w.Header())
	}
	types := map[string]string{
		"/js/main.js": "text/javascript; charset=utf-8", "/css/main.css": "text/css; charset=utf-8",
		"/img/favicon.svg": "image/svg+xml", "/i18n/sv.json": "application/json; charset=utf-8",
		"/manifest.webmanifest": "application/manifest+json; charset=utf-8", "/vendor/three.module.min.wasm": "application/wasm",
	}
	for p, ct := range types {
		w := do(h, "GET", p, "", nil)
		if w.Code != 200 || w.Header().Get("Content-Type") != ct {
			t.Errorf("%s: %d %q", p, w.Code, w.Header().Get("Content-Type"))
		}
	}
	w = do(h, "GET", "/js/main.js", "", nil)
	etag := w.Header().Get("ETag")
	if etag == "" || w.Header().Get("Cache-Control") != "no-cache" {
		t.Fatalf("caching headers: %v", w.Header())
	}
	if w := do(h, "GET", "/js/main.js", "", map[string]string{"If-None-Match": etag}); w.Code != 304 {
		t.Errorf("conditional GET: %d", w.Code)
	}
	w = do(h, "GET", "/js/main.js", "", map[string]string{"Accept-Encoding": "br, gzip"})
	if w.Header().Get("Content-Encoding") != "gzip" || !strings.Contains(w.Header().Get("Vary"), "Accept-Encoding") {
		t.Fatalf("gzip: %v", w.Header())
	}
	zr, err := gzip.NewReader(bytes.NewReader(w.Body.Bytes()))
	if err != nil {
		t.Fatal(err)
	}
	plain, _ := io.ReadAll(zr)
	if !bytes.Equal(plain, testWeb["js/main.js"].Data) {
		t.Fatal("gzip body differs")
	}
	if w.Header().Get("ETag") == etag {
		t.Error("gzip variant needs its own ETag")
	}
	if w := do(h, "GET", "/js/main.js", "", map[string]string{"Accept-Encoding": "gzip;q=0"}); w.Header().Get("Content-Encoding") != "" {
		t.Error("q=0 must disable gzip")
	}
	if w := do(h, "GET", "/vendor/three.module.min.wasm", "", nil); w.Header().Get("Cache-Control") != "public, max-age=86400" {
		t.Errorf("vendor caching: %v", w.Header())
	}
	// client-side routes get the app
	if w := do(h, "GET", "/help", "", nil); w.Code != 200 || !strings.Contains(w.Body.String(), "<title>YaY") {
		t.Errorf("/help: %d", w.Code)
	}
	for _, p := range []string{"/.hidden", "/js/engine/rules.test.mjs", "/js/", "/nope.js", "/embed.go", "/api/nope", "/api/scores/x"} {
		if w := do(h, "GET", p, "", nil); w.Code != 404 {
			t.Errorf("%s: %d, want 404", p, w.Code)
		}
	}
	if w := do(h, "PUT", "/index.html", "x", nil); w.Code != 405 {
		t.Errorf("PUT: %d", w.Code)
	}
}

func TestRedirectAndACME(t *testing.T) {
	root := t.TempDir()
	dir := filepath.Join(root, ".well-known", "acme-challenge")
	if err := os.MkdirAll(dir, 0o755); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(dir, "tok-EN_1"), []byte("proof"), 0o644); err != nil {
		t.Fatal(err)
	}
	s, _ := newTestServer(t, func(c *config.Config) { c.ACMEWebroot = root; c.TLSCert, c.TLSKey, c.TLSPort = "c", "k", 8443 })
	h := s.RedirectHandler()
	w := do(h, "GET", "http://game.example:8080/play?x=1", "", nil)
	if w.Code != 301 || w.Header().Get("Location") != "https://game.example:8443/play?x=1" {
		t.Fatalf("%d %v", w.Code, w.Header())
	}
	w = do(h, "GET", "http://game.example/.well-known/acme-challenge/tok-EN_1", "", nil)
	if w.Code != 200 || w.Body.String() != "proof" {
		t.Fatalf("acme: %d %q", w.Code, w.Body)
	}
	if w := do(h, "GET", "http://game.example/.well-known/acme-challenge/a.b", "", nil); w.Code != 404 {
		t.Errorf("non-token: %d", w.Code)
	}
	if w := do(h, "GET", "http://game.example/healthz", "", nil); w.Code != 200 {
		t.Errorf("healthz on the redirect port: %d", w.Code)
	}
	// the game handler answers ACME on plain HTTP only
	_, game := newTestServer(t, func(c *config.Config) { c.ACMEWebroot = root })
	if w := do(game, "GET", "http://game.example/.well-known/acme-challenge/tok-EN_1", "", nil); w.Body.String() != "proof" {
		t.Errorf("acme on the game port: %d %q", w.Code, w.Body)
	}
	s443, _ := newTestServer(t, func(c *config.Config) { c.TLSCert, c.TLSKey, c.TLSPort = "c", "k", 443 })
	h443 := s443.RedirectHandler()
	if w := do(h443, "GET", "http://[2001:db8::1]:80/", "", nil); w.Header().Get("Location") != "https://[2001:db8::1]/" {
		t.Errorf("v6 redirect: %v", w.Header().Get("Location"))
	}
}

func TestCertReloader(t *testing.T) {
	dir := t.TempDir()
	cert, key := filepath.Join(dir, "c.pem"), filepath.Join(dir, "k.pem")
	writePair := func(serial int64) {
		k, _ := ecdsa.GenerateKey(elliptic.P256(), rand.Reader)
		tmpl := &x509.Certificate{SerialNumber: big.NewInt(serial), Subject: pkix.Name{CommonName: "localhost"},
			NotBefore: time.Now().Add(-time.Hour), NotAfter: time.Now().Add(time.Hour), DNSNames: []string{"localhost"}}
		der, err := x509.CreateCertificate(rand.Reader, tmpl, tmpl, &k.PublicKey, k)
		if err != nil {
			t.Fatal(err)
		}
		kb, _ := x509.MarshalECPrivateKey(k)
		_ = os.WriteFile(cert, pem.EncodeToMemory(&pem.Block{Type: "CERTIFICATE", Bytes: der}), 0o600)
		_ = os.WriteFile(key, pem.EncodeToMemory(&pem.Block{Type: "EC PRIVATE KEY", Bytes: kb}), 0o600)
	}
	writePair(1)
	r, err := NewCertReloader(cert, key)
	if err != nil {
		t.Fatal(err)
	}
	c, _ := r.GetCertificate(nil)
	if c.Leaf.SerialNumber.Int64() != 1 {
		t.Fatal("serial 1 expected")
	}
	writePair(2)
	if err := r.Reload(); err != nil {
		t.Fatal(err)
	}
	if c, _ := r.GetCertificate(nil); c.Leaf.SerialNumber.Int64() != 2 {
		t.Fatal("reload did not swap the certificate")
	}
	_ = os.WriteFile(key, []byte("garbage"), 0o600)
	if err := r.Reload(); err == nil {
		t.Fatal("broken key must fail")
	}
	if c, _ := r.GetCertificate(nil); c.Leaf.SerialNumber.Int64() != 2 {
		t.Fatal("failed reload must keep the old certificate")
	}
	if cfg := r.TLSConfig(); cfg.MinVersion < 0x0303 {
		t.Fatal("TLS 1.2 minimum")
	}

	// HSTS is sent over TLS
	_, h := newTestServer(t, nil)
	req := httptest.NewRequest("GET", "https://localhost/healthz", nil)
	req.TLS = &tls.ConnectionState{}
	w := httptest.NewRecorder()
	h.ServeHTTP(w, req)
	if w.Header().Get("Strict-Transport-Security") != "max-age=31536000" {
		t.Errorf("HSTS over TLS: %q", w.Header().Get("Strict-Transport-Security"))
	}
	// behind a trusted proxy that terminated TLS
	_, hp := newTestServer(t, func(c *config.Config) { _ = c.TrustedProxies.Set("192.0.2.0/24") })
	if w := do(hp, "GET", "/healthz", "", map[string]string{"X-Forwarded-Proto": "https"}); w.Header().Get("Strict-Transport-Security") == "" {
		t.Error("HSTS missing behind a trusted TLS proxy")
	}
	if w := do(h, "GET", "/healthz", "", map[string]string{"X-Forwarded-Proto": "https"}); w.Header().Get("Strict-Transport-Security") != "" {
		t.Error("X-Forwarded-Proto from an untrusted peer must be ignored")
	}
	_, h0 := newTestServer(t, func(c *config.Config) { c.HSTS = config.Duration{} })
	w = httptest.NewRecorder()
	h0.ServeHTTP(w, req)
	if w.Header().Get("Strict-Transport-Security") != "" {
		t.Error("-hsts 0 disables HSTS")
	}
}
