// Package server implements the HTTP side of YaY: the static web client,
// the high score API, the client configuration endpoint and the health
// check, wrapped in security headers, request logging and per-IP rate
// limiting.
package server

import (
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"io/fs"
	"log/slog"
	"mime"
	"net/http"
	"net/url"
	"strconv"
	"strings"
	"time"

	"github.com/rom/YaY/internal/config"
	"github.com/rom/YaY/internal/scores"
)

// maxScoreBody is the largest accepted POST /api/scores body.
const maxScoreBody = 4 << 10

// Server holds the dependencies of the HTTP handlers.
type Server struct {
	cfg     *config.Config
	store   *scores.Store
	static  *staticHandler
	limiter *rateLimiter
	ips     *clientIPResolver
	log     *slog.Logger
	version string
	csp     string
	hsts    string
}

// New creates the server. web is the root of the client files (index.html at
// its top level). cacheAssets keeps files in memory once read (embedded,
// immutable files); without it (-web-dir) every request reads the disk.
func New(cfg *config.Config, store *scores.Store, web fs.FS, cacheAssets bool, version string, log *slog.Logger) (*Server, error) {
	ips, err := newClientIPResolver(cfg.TrustedProxies, cfg.TrustProxyHeaders)
	if err != nil {
		return nil, err
	}
	s := &Server{
		cfg:     cfg,
		store:   store,
		static:  newStaticHandler(web, cacheAssets),
		limiter: newRateLimiter(cfg.RateLimit, time.Minute),
		ips:     ips,
		log:     log,
		version: version,
		csp:     ContentSecurityPolicy(cfg.FrameAncestors),
	}
	if secs := int64(cfg.HSTS.Seconds()); secs > 0 {
		s.hsts = "max-age=" + strconv.FormatInt(secs, 10)
	}
	return s, nil
}

// ContentSecurityPolicy returns the policy sent with every response. Scripts
// and styles come only from the game's own origin: no inline code, no eval.
// Inline style attributes set from JavaScript (element.style) are not
// affected by style-src.
func ContentSecurityPolicy(frameAncestors string) string {
	return "default-src 'self'; script-src 'self'; style-src 'self'; " +
		"img-src 'self' data: blob:; media-src 'self' data: blob:; connect-src 'self'; " +
		"worker-src 'self' blob:; font-src 'self' data:; manifest-src 'self'; object-src 'none'; " +
		"base-uri 'none'; form-action 'self'; " +
		"frame-ancestors " + strings.Join(strings.Fields(frameAncestors), " ")
}

// Handler returns the complete HTTP handler of the game.
func (s *Server) Handler() http.Handler {
	mux := http.NewServeMux()
	mux.HandleFunc("GET /healthz", s.handleHealth)
	mux.HandleFunc("GET /api/scores", s.handleGetScores)
	mux.HandleFunc("POST /api/scores", s.handlePostScore)
	mux.HandleFunc("GET /api/config", s.handleConfig)
	mux.HandleFunc("GET /api/", func(w http.ResponseWriter, r *http.Request) {
		writeJSON(w, http.StatusNotFound, map[string]string{"error": "not found"})
	})
	if s.cfg.ACMEWebroot != "" {
		// answers on plain HTTP only (http-01 challenges never use HTTPS)
		acme := ACMEHandler(s.cfg.ACMEWebroot)
		mux.HandleFunc("GET /.well-known/acme-challenge/", func(w http.ResponseWriter, r *http.Request) {
			if r.TLS != nil {
				http.NotFound(w, r)
				return
			}
			acme.ServeHTTP(w, r)
		})
	}
	mux.Handle("GET /", s.static)
	return s.recoverer(s.logRequests(s.securityHeaders(mux)))
}

// RedirectHandler is the handler of the plain HTTP port when HTTPS runs on
// -tls-port: ACME http-01 challenges from the webroot (when set), the health
// check, and a permanent redirect to HTTPS for everything else.
func (s *Server) RedirectHandler() http.Handler {
	mux := http.NewServeMux()
	if s.cfg.ACMEWebroot != "" {
		mux.Handle("GET /.well-known/acme-challenge/", ACMEHandler(s.cfg.ACMEWebroot))
	}
	mux.HandleFunc("GET /healthz", s.handleHealth)
	httpsPort := s.cfg.HTTPSPort()
	mux.HandleFunc("/", func(w http.ResponseWriter, r *http.Request) {
		host := r.Host
		if h, _, err := splitHostPortLoose(host); err == nil {
			host = h
		}
		if !validHost(host) {
			http.Error(w, "bad host", http.StatusBadRequest)
			return
		}
		target := "https://" + joinHostPort(host, httpsPort) + r.URL.RequestURI()
		http.Redirect(w, r, target, http.StatusMovedPermanently)
	})
	return s.recoverer(s.logRequests(s.securityHeaders(mux)))
}

func (s *Server) handleHealth(w http.ResponseWriter, _ *http.Request) {
	w.Header().Set("Content-Type", "text/plain; charset=utf-8")
	w.Header().Set("Cache-Control", "no-store")
	_, _ = io.WriteString(w, "ok\n")
}

// ScoresResponse is the body of GET /api/scores.
type ScoresResponse struct {
	Difficulty string         `json:"difficulty"`
	Ruleset    string         `json:"ruleset"`
	Mode       string         `json:"mode"`
	Limit      int            `json:"limit"`
	Entries    []scores.Entry `json:"entries"`
}

func (s *Server) handleGetScores(w http.ResponseWriter, r *http.Request) {
	v := r.URL.Query()
	q := scores.Query{Difficulty: v.Get("difficulty"), Ruleset: v.Get("ruleset"), Mode: v.Get("mode")}
	if l := v.Get("limit"); l != "" {
		n, err := strconv.Atoi(l)
		if err != nil || n < 1 {
			writeJSON(w, http.StatusBadRequest, map[string]string{"error": "limit must be a positive number"})
			return
		}
		q.Limit = n
	}
	if err := scores.CheckQuery(&q); err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": err.Error()})
		return
	}
	entries, err := s.store.List(q)
	if err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": err.Error()})
		return
	}
	writeJSON(w, http.StatusOK, ScoresResponse{Difficulty: q.Difficulty, Ruleset: q.Ruleset, Mode: q.Mode, Limit: q.Limit, Entries: entries})
}

// SubmitRequest is the body of POST /api/scores. Unknown fields are ignored;
// the date is always set by the server.
type SubmitRequest struct {
	Name       string `json:"name"`
	Score      int    `json:"score"`
	Difficulty string `json:"difficulty"`
	Ruleset    string `json:"ruleset"`
	Mode       string `json:"mode"`
	Level      int    `json:"level"`
	Rounds     int    `json:"rounds"`
	Yatzies    int    `json:"yatzies"`
}

// SubmitResponse is the body of a POST /api/scores answer.
type SubmitResponse struct {
	Accepted bool          `json:"accepted"`
	Rank     int           `json:"rank"`
	RankAll  int           `json:"rankAll"`
	Entry    *scores.Entry `json:"entry,omitempty"`
	Error    string        `json:"error,omitempty"`
}

func (s *Server) handlePostScore(w http.ResponseWriter, r *http.Request) {
	reject := func(status int, msg string) {
		writeJSON(w, status, SubmitResponse{Accepted: false, Error: msg})
	}
	if err := sameOrigin(r); err != nil {
		reject(http.StatusForbidden, err.Error())
		return
	}
	if !s.limiter.Allow(s.ips.ClientIP(r)) {
		w.Header().Set("Retry-After", "60")
		reject(http.StatusTooManyRequests, "too many score submissions, try again in a minute")
		return
	}
	mt, _, err := mime.ParseMediaType(r.Header.Get("Content-Type"))
	if err != nil || mt != "application/json" {
		reject(http.StatusUnsupportedMediaType, "Content-Type must be application/json")
		return
	}
	var req SubmitRequest
	dec := json.NewDecoder(http.MaxBytesReader(w, r.Body, maxScoreBody))
	if err := dec.Decode(&req); err != nil {
		var mbe *http.MaxBytesError
		if errors.As(err, &mbe) {
			reject(http.StatusRequestEntityTooLarge, "request body too large")
			return
		}
		reject(http.StatusBadRequest, "malformed JSON: "+err.Error())
		return
	}
	if dec.More() {
		reject(http.StatusBadRequest, "malformed JSON: trailing data")
		return
	}
	res, err := s.store.Submit(scores.Entry{
		Name: req.Name, Score: req.Score, Difficulty: req.Difficulty, Ruleset: req.Ruleset,
		Mode: req.Mode, Level: req.Level, Rounds: req.Rounds, Yatzies: req.Yatzies,
	})
	if errors.Is(err, scores.ErrInvalid) {
		reject(http.StatusBadRequest, err.Error())
		return
	}
	if err != nil {
		s.log.Error("storing score failed", "err", err)
		reject(http.StatusInternalServerError, "could not store the score")
		return
	}
	e := res.Entry
	s.log.Info("score submitted", "name", e.Name, "score", e.Score, "difficulty", e.Difficulty,
		"ruleset", e.Ruleset, "mode", e.Mode, "level", e.Level, "rank", res.Rank)
	writeJSON(w, http.StatusOK, SubmitResponse{Accepted: true, Rank: res.Rank, RankAll: res.RankAll, Entry: &e})
}

// sameOrigin rejects cross-site score submissions. Browsers send Origin on
// POST and Sec-Fetch-Site on all requests; non-browser clients send neither
// and are let through (they are rate limited and validated like everyone).
func sameOrigin(r *http.Request) error {
	if sfs := r.Header.Get("Sec-Fetch-Site"); sfs != "" && sfs != "same-origin" && sfs != "none" {
		return fmt.Errorf("cross-site request refused (Sec-Fetch-Site: %s)", sfs)
	}
	o := r.Header.Get("Origin")
	if o == "" {
		return nil
	}
	u, err := url.Parse(o)
	if err != nil || u.Host == "" || !strings.EqualFold(u.Host, r.Host) {
		return fmt.Errorf("cross-origin request refused (Origin: %s)", o)
	}
	return nil
}

// ClientConfig is the body of GET /api/config: defaults for the browser
// client (the player's own settings in localStorage take precedence).
type ClientConfig struct {
	Lang           string         `json:"lang"`
	Difficulty     string         `json:"difficulty"`
	Ruleset        string         `json:"ruleset"`
	View           string         `json:"view"`
	Theme          string         `json:"theme"`
	Demo           bool           `json:"demo"`
	ArcadeMode     string         `json:"arcadeMode"`
	MusicVolume    int            `json:"musicVolume"` // 0..100
	SFXVolume      int            `json:"sfxVolume"`   // 0..100
	AttractSeconds int            `json:"attractSeconds"`
	MaxNameLength  int            `json:"maxNameLength"`
	ScoreCaps      map[string]int `json:"scoreCaps"`
	Difficulties   []string       `json:"difficulties"`
	Rulesets       []string       `json:"rulesets"`
	Version        string         `json:"version"`
}

func (s *Server) handleConfig(w http.ResponseWriter, _ *http.Request) {
	c := s.cfg
	writeJSON(w, http.StatusOK, ClientConfig{
		Lang: c.Lang, Difficulty: c.Difficulty, Ruleset: c.Ruleset, View: c.View, Theme: c.Theme,
		Demo: c.Demo, ArcadeMode: c.ArcadeMode, MusicVolume: c.MusicVolume, SFXVolume: c.SFXVolume,
		AttractSeconds: c.AttractSeconds, MaxNameLength: c.MaxNameLength, ScoreCaps: c.ScoreCaps,
		Difficulties: config.Difficulties, Rulesets: config.Rulesets, Version: s.version,
	})
}

func writeJSON(w http.ResponseWriter, status int, v any) {
	b, err := json.Marshal(v)
	if err != nil {
		http.Error(w, "internal error", http.StatusInternalServerError)
		return
	}
	h := w.Header()
	h.Set("Content-Type", "application/json; charset=utf-8")
	h.Set("Cache-Control", "no-store")
	w.WriteHeader(status)
	_, _ = w.Write(append(b, '\n'))
}

// ACMEHandler serves the files of webroot/.well-known/acme-challenge.
func ACMEHandler(webroot string) http.Handler {
	dir := http.Dir(webroot)
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		token := strings.TrimPrefix(r.URL.Path, "/.well-known/acme-challenge/")
		// ACME tokens are base64url: anything else is not ours
		if token == "" || strings.Trim(token, "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_") != "" {
			http.NotFound(w, r)
			return
		}
		f, err := dir.Open("/.well-known/acme-challenge/" + token)
		if err != nil {
			http.NotFound(w, r)
			return
		}
		defer f.Close()
		if st, err := f.Stat(); err != nil || !st.Mode().IsRegular() {
			http.NotFound(w, r)
			return
		}
		w.Header().Set("Content-Type", "text/plain")
		w.Header().Set("Cache-Control", "no-store")
		_, _ = io.Copy(w, io.LimitReader(f, 1<<16))
	})
}
