package server

import (
	"bytes"
	"compress/gzip"
	"crypto/sha256"
	"encoding/hex"
	"io/fs"
	"net/http"
	"path"
	"strconv"
	"strings"
	"sync"
	"time"
)

// contentTypes maps file extensions to MIME types. A fixed table keeps the
// answer independent of the host's /etc/mime.types (which the sandbox would
// hide anyway).
var contentTypes = map[string]string{
	".html":        "text/html; charset=utf-8",
	".htm":         "text/html; charset=utf-8",
	".css":         "text/css; charset=utf-8",
	".js":          "text/javascript; charset=utf-8",
	".mjs":         "text/javascript; charset=utf-8",
	".json":        "application/json; charset=utf-8",
	".map":         "application/json; charset=utf-8",
	".webmanifest": "application/manifest+json; charset=utf-8",
	".txt":         "text/plain; charset=utf-8",
	".md":          "text/markdown; charset=utf-8",
	".svg":         "image/svg+xml",
	".png":         "image/png",
	".jpg":         "image/jpeg",
	".jpeg":        "image/jpeg",
	".gif":         "image/gif",
	".webp":        "image/webp",
	".avif":        "image/avif",
	".ico":         "image/x-icon",
	".wasm":        "application/wasm",
	".mp3":         "audio/mpeg",
	".ogg":         "audio/ogg",
	".opus":        "audio/ogg",
	".wav":         "audio/wav",
	".m4a":         "audio/mp4",
	".mp4":         "video/mp4",
	".webm":        "video/webm",
	".woff":        "font/woff",
	".woff2":       "font/woff2",
	".ttf":         "font/ttf",
	".glb":         "model/gltf-binary",
	".gltf":        "model/gltf+json",
}

// compressible lists the types worth gzipping.
func compressible(ctype string) bool {
	return strings.HasPrefix(ctype, "text/") || strings.HasPrefix(ctype, "application/json") ||
		strings.HasPrefix(ctype, "application/manifest") || strings.HasPrefix(ctype, "image/svg") ||
		strings.HasPrefix(ctype, "application/wasm") || strings.HasPrefix(ctype, "model/gltf+json")
}

// asset is a file ready to be served.
type asset struct {
	data, gz []byte
	ctype    string
	etag     string
	modTime  time.Time
}

// staticHandler serves the web client from an fs.FS. With cache set (the
// embedded, immutable files) every file is read, hashed and compressed once;
// otherwise (-web-dir, for development) it is read on every request so edits
// show up immediately.
type staticHandler struct {
	fsys  fs.FS
	cache bool
	mu    sync.RWMutex
	files map[string]*asset
}

func newStaticHandler(fsys fs.FS, cache bool) *staticHandler {
	return &staticHandler{fsys: fsys, cache: cache, files: map[string]*asset{}}
}

func (h *staticHandler) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	name, ok := cleanPath(r.URL.Path)
	if !ok {
		http.NotFound(w, r)
		return
	}
	a, err := h.load(name)
	if err != nil && path.Ext(name) == "" {
		// client-side routes (/help, /play, ...) get the single page app
		name = "index.html"
		a, err = h.load(name)
	}
	if err != nil {
		http.NotFound(w, r)
		return
	}
	hd := w.Header()
	hd.Set("Content-Type", a.ctype)
	if strings.HasPrefix(name, "vendor/") || strings.HasPrefix(name, "img/") {
		// third-party code and images change rarely
		hd.Set("Cache-Control", "public, max-age=86400")
	} else {
		// the client is not fingerprinted: always revalidate (cheap 304s via
		// ETag), so an upgrade never mixes old and new modules
		hd.Set("Cache-Control", "no-cache")
	}
	body, etag := a.data, a.etag
	if a.gz != nil {
		hd.Add("Vary", "Accept-Encoding")
		if acceptsGzip(r) {
			body, etag = a.gz, strings.TrimSuffix(a.etag, `"`)+`-gz"`
			hd.Set("Content-Encoding", "gzip")
		}
	}
	hd.Set("ETag", etag)
	http.ServeContent(w, r, name, a.modTime, bytes.NewReader(body))
}

// cleanPath maps a URL path to a file name inside the FS. Hidden files and
// directories other than the root are refused.
func cleanPath(p string) (string, bool) {
	if p == "/" || p == "" {
		return "index.html", true
	}
	if strings.HasSuffix(p, "/") || strings.Contains(p, "\x00") || strings.Contains(p, "\\") {
		return "", false
	}
	name := strings.TrimPrefix(path.Clean(p), "/")
	if !fs.ValidPath(name) {
		return "", false
	}
	for _, seg := range strings.Split(name, "/") {
		if strings.HasPrefix(seg, ".") || seg == "embed.go" {
			return "", false
		}
	}
	// Node test files live next to the modules they test; never serve them
	if strings.HasSuffix(name, ".test.mjs") || strings.HasSuffix(name, ".test.js") {
		return "", false
	}
	return name, true
}

func (h *staticHandler) load(name string) (*asset, error) {
	if h.cache {
		h.mu.RLock()
		a := h.files[name]
		h.mu.RUnlock()
		if a != nil {
			return a, nil
		}
	}
	st, err := fs.Stat(h.fsys, name)
	if err != nil {
		return nil, err
	}
	if st.IsDir() || !st.Mode().IsRegular() {
		return nil, fs.ErrNotExist
	}
	data, err := fs.ReadFile(h.fsys, name)
	if err != nil {
		return nil, err
	}
	ctype := contentTypes[strings.ToLower(path.Ext(name))]
	if ctype == "" {
		ctype = "application/octet-stream"
	}
	sum := sha256.Sum256(data)
	a := &asset{data: data, ctype: ctype, etag: `"` + hex.EncodeToString(sum[:12]) + `"`, modTime: st.ModTime()}
	if compressible(ctype) && len(data) > 512 {
		var buf bytes.Buffer
		zw, _ := gzip.NewWriterLevel(&buf, gzip.BestCompression)
		_, _ = zw.Write(data)
		_ = zw.Close()
		if buf.Len() < len(data)*9/10 {
			a.gz = buf.Bytes()
		}
	}
	if h.cache {
		h.mu.Lock()
		h.files[name] = a
		h.mu.Unlock()
	}
	return a, nil
}

func acceptsGzip(r *http.Request) bool {
	for _, part := range strings.Split(r.Header.Get("Accept-Encoding"), ",") {
		enc, params, _ := strings.Cut(strings.TrimSpace(part), ";")
		if !strings.EqualFold(strings.TrimSpace(enc), "gzip") {
			continue
		}
		q := strings.TrimSpace(params)
		if v, ok := strings.CutPrefix(q, "q="); ok {
			f, err := strconv.ParseFloat(v, 64)
			return err == nil && f > 0
		}
		return true
	}
	return false
}
