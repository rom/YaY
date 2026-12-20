// Command yay is the YaY game server: a single static
// binary that serves the embedded browser client, the high score API and the
// client configuration, optionally over HTTPS, and confines itself with the
// Linux sandbox once its sockets are open.
package main

import (
	"context"
	"crypto/tls"
	"errors"
	"flag"
	"fmt"
	"io/fs"
	"log/slog"
	"net"
	"net/http"
	"os"
	"os/signal"
	"path/filepath"
	"strings"
	"syscall"
	"time"

	"github.com/rom/YaY/internal/config"
	"github.com/rom/YaY/internal/sandbox"
	"github.com/rom/YaY/internal/scores"
	"github.com/rom/YaY/internal/server"
	"github.com/rom/YaY/web"
)

// version is set at build time: -ldflags "-X main.version=..."
var version = "dev"

func main() {
	os.Exit(run(os.Args[1:]))
}

func run(args []string) int {
	cfg, cmd, err := config.Load(args, os.Environ(), os.Stderr)
	if errors.Is(err, flag.ErrHelp) {
		return 0
	}
	if err != nil {
		fmt.Fprintln(os.Stderr, "yay: configuration error:\n"+indent(err.Error()))
		return 2
	}
	switch {
	case cmd.Version:
		fmt.Println("yay", version)
		return 0
	case cmd.PrintConfig:
		_, _ = os.Stdout.Write(cfg.JSON())
		return 0
	case cmd.CheckConfig:
		fmt.Println("configuration OK")
		return 0
	}

	log := newLogger(cfg)
	slog.SetDefault(log)
	if err := serve(cfg, log); err != nil {
		log.Error("fatal", "err", err)
		return 1
	}
	return 0
}

func serve(cfg *config.Config, log *slog.Logger) error {
	log.Info("starting YaY – Yet another Yatzi", "version", version, "config", cfg.ConfigFile)

	// --- everything that needs files or privileges happens first --------
	if err := os.MkdirAll(cfg.DataDir, 0o700); err != nil {
		return fmt.Errorf("creating data directory: %w", err)
	}
	store, err := scores.Open(cfg.DataDir, scores.Options{
		MaxNameLength: cfg.MaxNameLength, MaxEntries: cfg.MaxEntries, Caps: cfg.ScoreCaps, Log: log,
	})
	if err != nil {
		return err
	}

	var webFS fs.FS
	cacheAssets := true
	if cfg.WebDir != "" {
		webFS = os.DirFS(cfg.WebDir)
		cacheAssets = false
		log.Info("serving the web client from disk", "dir", cfg.WebDir)
	} else {
		webFS = web.FS
	}
	srv, err := server.New(cfg, store, webFS, cacheAssets, version, log)
	if err != nil {
		return err
	}

	var certs *server.CertReloader
	var tlsCfg *tls.Config
	if cfg.TLSEnabled() {
		if certs, err = server.NewCertReloader(cfg.TLSCert, cfg.TLSKey); err != nil {
			return err
		}
		tlsCfg = certs.TLSConfig()
		log.Info("TLS enabled", "cert", cfg.TLSCert, "expires", certs.NotAfter().Format(time.RFC3339))
	}

	// Listeners: the main port serves the game (HTTPS when TLS is on and no
	// -tls-port is set). With -tls-port, HTTPS runs there and the main port
	// serves plain HTTP: a redirect (+ ACME challenges) or the game itself.
	type listener struct {
		ln      net.Listener
		handler http.Handler
		tls     bool
		what    string
	}
	var lns []listener
	ports := []int{}
	open := func(port int, h http.Handler, useTLS bool, what string) error {
		l, err := net.Listen("tcp", cfg.Addr(port))
		if err != nil {
			return fmt.Errorf("listen %s: %w", cfg.Addr(port), err)
		}
		lns = append(lns, listener{l, h, useTLS, what})
		ports = append(ports, port)
		return nil
	}
	switch {
	case !cfg.TLSEnabled():
		err = open(cfg.Port, srv.Handler(), false, "game")
	case cfg.TLSPort == 0:
		err = open(cfg.Port, srv.Handler(), true, "game")
	default:
		if err = open(cfg.TLSPort, srv.Handler(), true, "game"); err == nil {
			if cfg.HTTPSRedirect {
				err = open(cfg.Port, srv.RedirectHandler(), false, "redirect to HTTPS")
			} else {
				err = open(cfg.Port, srv.Handler(), false, "game")
			}
		}
	}
	if err != nil {
		for _, l := range lns {
			_ = l.ln.Close()
		}
		return err
	}

	// --- confine the process ---------------------------------------------
	if err := applySandbox(cfg, ports, log); err != nil {
		return err
	}
	if err := checkWritable(cfg.DataDir); err != nil {
		return fmt.Errorf("data directory %s is not writable (high scores could not be saved): %w", cfg.DataDir, err)
	}

	// --- serve -----------------------------------------------------------
	errLog := slog.NewLogLogger(log.Handler(), slog.LevelDebug)
	var servers []*http.Server
	errc := make(chan error, len(lns))
	for _, l := range lns {
		hs := &http.Server{
			Handler:           l.handler,
			ReadHeaderTimeout: 10 * time.Second,
			ReadTimeout:       cfg.ReadTimeout.Duration,
			WriteTimeout:      cfg.WriteTimeout.Duration,
			IdleTimeout:       cfg.IdleTimeout.Duration,
			MaxHeaderBytes:    cfg.MaxHeaderBytes,
			ErrorLog:          errLog,
		}
		servers = append(servers, hs)
		scheme := "http"
		if l.tls {
			scheme = "https"
			hs.TLSConfig = tlsCfg
			go func(ln net.Listener) { errc <- hs.ServeTLS(ln, "", "") }(l.ln)
		} else {
			go func(ln net.Listener) { errc <- hs.Serve(ln) }(l.ln)
		}
		log.Info("listening", "url", scheme+"://"+displayAddr(l.ln.Addr()), "serves", l.what)
	}

	sigs := make(chan os.Signal, 4)
	signal.Notify(sigs, syscall.SIGINT, syscall.SIGTERM, syscall.SIGHUP)
	for {
		select {
		case err := <-errc:
			if !errors.Is(err, http.ErrServerClosed) {
				shutdown(servers, cfg.ShutdownTimeout.Duration, log)
				return err
			}
		case sig := <-sigs:
			if sig == syscall.SIGHUP {
				reload(certs, log)
				continue
			}
			log.Info("shutting down", "signal", sig.String())
			shutdown(servers, cfg.ShutdownTimeout.Duration, log)
			return nil
		}
	}
}

// applySandbox confines the process according to the configuration.
func applySandbox(cfg *config.Config, ports []int, log *slog.Logger) error {
	if !cfg.Sandbox {
		log.Warn("sandbox disabled by configuration")
		return nil
	}
	var ro []string
	if cfg.WebDir != "" {
		ro = append(ro, cfg.WebDir)
	}
	if cfg.ConfigFile != "" {
		ro = append(ro, cfg.ConfigFile)
	}
	if cfg.ACMEWebroot != "" {
		ro = append(ro, cfg.ACMEWebroot)
	}
	if cfg.TLSEnabled() {
		// whole directories: renewals replace the files (rename, symlink
		// switch), which must stay readable for the SIGHUP reload
		for _, f := range []string{cfg.TLSCert, cfg.TLSKey} {
			ro = append(ro, filepath.Dir(f))
			if real, err := filepath.EvalSymlinks(f); err == nil {
				ro = append(ro, filepath.Dir(real))
			}
		}
	}
	chown := []string{cfg.DataDir}
	if matches, err := filepath.Glob(filepath.Join(cfg.DataDir, "*")); err == nil {
		chown = append(chown, matches...)
	}
	rep, err := sandbox.Apply(sandbox.Options{
		User:          cfg.User,
		Group:         cfg.Group,
		Chown:         chown,
		NoNewPrivs:    cfg.NoNewPrivs,
		Landlock:      cfg.Landlock,
		Seccomp:       cfg.Seccomp,
		SeccompAction: sandbox.SeccompAction(cfg.SeccompAction),
		DropCaps:      cfg.DropCaps,
		ReadOnly:      ro,
		ReadWrite:     []string{cfg.DataDir},
		BindPorts:     ports,
		Strict:        cfg.SandboxStrict,
		Log:           log,
	})
	if err != nil {
		return fmt.Errorf("sandbox: %w", err)
	}
	log.Info("sandbox applied", rep.Attrs()...)
	return nil
}

// checkWritable creates and removes a file in dir, as the score store will.
func checkWritable(dir string) error {
	f, err := os.CreateTemp(dir, ".write-test-*")
	if err != nil {
		return err
	}
	name := f.Name()
	_ = f.Close()
	return os.Remove(name)
}

func reload(certs *server.CertReloader, log *slog.Logger) {
	if certs == nil {
		log.Info("SIGHUP received; TLS is off, nothing to reload")
		return
	}
	if err := certs.Reload(); err != nil {
		log.Error("TLS certificate reload failed; keeping the previous certificate", "err", err)
		return
	}
	log.Info("TLS certificate reloaded", "expires", certs.NotAfter().Format(time.RFC3339))
}

func shutdown(servers []*http.Server, timeout time.Duration, log *slog.Logger) {
	ctx, cancel := context.WithTimeout(context.Background(), timeout)
	defer cancel()
	for _, s := range servers {
		if err := s.Shutdown(ctx); err != nil {
			log.Warn("graceful shutdown incomplete", "err", err)
		}
	}
	log.Info("stopped")
}

func newLogger(cfg *config.Config) *slog.Logger {
	var level slog.Level
	_ = level.UnmarshalText([]byte(cfg.LogLevel))
	opts := &slog.HandlerOptions{Level: level}
	if cfg.LogFormat == "json" {
		return slog.New(slog.NewJSONHandler(os.Stderr, opts))
	}
	return slog.New(slog.NewTextHandler(os.Stderr, opts))
}

func displayAddr(a net.Addr) string {
	s := a.String()
	if strings.HasPrefix(s, "0.0.0.0:") || strings.HasPrefix(s, "[::]:") {
		_, port, _ := net.SplitHostPort(s)
		return "localhost:" + port
	}
	return s
}

func indent(s string) string {
	return "  " + strings.ReplaceAll(s, "\n", "\n  ")
}
