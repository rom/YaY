// Package config loads and validates the YaY server configuration.
//
// Precedence, lowest first:
//
//	built-in defaults < JSON config file < YAY_* environment variables <
//	command-line flags
//
// The config file is the one named by -config (or YAY_CONFIG); without it
// ./yay.json and then /etc/yay/yay.json are used when they exist.
//
// Every option has one canonical name that is used everywhere: as the flag
// (-data-dir), as the key in the JSON file ("data-dir") and, upper-cased with
// dashes turned into underscores, as the environment variable
// (YAY_DATA_DIR). Unknown keys in the file and unknown YAY_* variables are
// rejected, so typos never pass silently.
package config

import (
	"bytes"
	"encoding/json"
	"errors"
	"flag"
	"fmt"
	"io"
	"net"
	"net/netip"
	"os"
	"regexp"
	"sort"
	"strconv"
	"strings"
	"time"
)

// EnvPrefix is the prefix of all environment variables read by Load.
const EnvPrefix = "YAY_"

// DefaultConfigFiles are tried, in order, when no config file is named.
var DefaultConfigFiles = []string{"yay.json", "/etc/yay/yay.json"}

// Allowed values of the enumerated options.
var (
	Languages    = []string{"en", "sv"}
	Difficulties = []string{"super-easy", "easy", "normal", "hard", "super-hard", "insane"}
	Rulesets     = []string{"yatzy", "yahtzee", "maxi", "forced", "triple", "generala"}
	Modes        = []string{"campaign", "quick"}
	Views        = []string{"2d", "3d"}
	ArcadeModes  = []string{"auto", "on", "off"}
	LogLevels    = []string{"debug", "info", "warn", "error"}
	LogFormats   = []string{"text", "json"}
	SeccompModes = []string{"errno", "kill", "log"}
)

// DefaultScoreCaps are the theoretical maximum scores of one game per
// ruleset (the client rules engine computes the same values).
func DefaultScoreCaps() ScoreCaps {
	return ScoreCaps{"yatzy": 374, "forced": 374, "yahtzee": 1575, "maxi": 649, "triple": 2244, "generala": 370}
}

// Config is the effective server configuration. The JSON names are the
// option names; -print-config output is a valid config file.
type Config struct {
	// ConfigFile is the file the configuration was read from ("" = none).
	ConfigFile string `json:"-"`

	// network
	Listen            string   `json:"listen"`
	Port              int      `json:"port"`
	TLSCert           string   `json:"tls-cert"`
	TLSKey            string   `json:"tls-key"`
	TLSPort           int      `json:"tls-port"`
	HTTPSRedirect     bool     `json:"https-redirect"`
	ACMEWebroot       string   `json:"acme-webroot"`
	HSTS              Duration `json:"hsts"`
	TrustedProxies    CIDRList `json:"trusted-proxies"`
	TrustProxyHeaders bool     `json:"trust-proxy-headers"`
	ReadTimeout       Duration `json:"read-timeout"`
	WriteTimeout      Duration `json:"write-timeout"`
	IdleTimeout       Duration `json:"idle-timeout"`
	ShutdownTimeout   Duration `json:"shutdown-timeout"`
	MaxHeaderBytes    int      `json:"max-header-bytes"`
	FrameAncestors    string   `json:"frame-ancestors"`

	// files and logging
	DataDir   string `json:"data-dir"`
	WebDir    string `json:"web-dir"`
	LogLevel  string `json:"log-level"`
	LogFormat string `json:"log-format"`

	// high scores
	MaxNameLength int       `json:"max-name-length"`
	RateLimit     int       `json:"rate-limit"`
	MaxEntries    int       `json:"max-entries"`
	ScoreCaps     ScoreCaps `json:"score-caps"`

	// defaults handed to the browser client (GET /api/config)
	Lang           string `json:"lang"`
	Difficulty     string `json:"difficulty"`
	Ruleset        string `json:"ruleset"`
	View           string `json:"view"`
	Theme          string `json:"theme"`
	Demo           bool   `json:"demo"`
	AttractSeconds int    `json:"attract-seconds"`
	MusicVolume    int    `json:"music-volume"`
	SFXVolume      int    `json:"sfx-volume"`
	ArcadeMode     string `json:"arcade-mode"`

	// self-sandboxing (Linux)
	Sandbox       bool   `json:"sandbox"`
	Landlock      bool   `json:"landlock"`
	Seccomp       bool   `json:"seccomp"`
	SeccompAction string `json:"seccomp-action"`
	DropCaps      bool   `json:"drop-caps"`
	NoNewPrivs    bool   `json:"no-new-privs"`
	SandboxStrict bool   `json:"sandbox-strict"`
	User          string `json:"user"`
	Group         string `json:"group"`
}

// Command holds the flags that select an action instead of configuring the
// server. They are accepted on the command line only.
type Command struct {
	Version     bool
	PrintConfig bool
	CheckConfig bool
}

// Defaults returns the built-in configuration.
func Defaults() *Config {
	return &Config{
		Listen:          "127.0.0.1",
		Port:            8080,
		HTTPSRedirect:   true,
		HSTS:            Duration{365 * 24 * time.Hour},
		DataDir:         "data",
		ReadTimeout:     Duration{15 * time.Second},
		WriteTimeout:    Duration{30 * time.Second},
		IdleTimeout:     Duration{120 * time.Second},
		ShutdownTimeout: Duration{10 * time.Second},
		MaxHeaderBytes:  32 << 10,
		FrameAncestors:  "'self'",
		LogLevel:        "info",
		LogFormat:       "text",
		MaxNameLength:   16,
		RateLimit:       20,
		MaxEntries:      200,
		ScoreCaps:       DefaultScoreCaps(),
		Lang:            "en",
		Difficulty:      "normal",
		Ruleset:         "yatzy",
		View:            "3d",
		Theme:           "classic",
		AttractSeconds:  60,
		MusicVolume:     70,
		SFXVolume:       80,
		ArcadeMode:      "auto",
		Sandbox:         true,
		Landlock:        true,
		Seccomp:         true,
		SeccompAction:   "errno",
		DropCaps:        true,
		NoNewPrivs:      true,
	}
}

// bind registers every configuration option on fs, writing into c. The
// current values of c become the flag defaults.
func bind(fs *flag.FlagSet, c *Config) {
	fs.StringVar(&c.Listen, "listen", c.Listen, "address to listen on (IP or host name; empty = all interfaces)")
	fs.IntVar(&c.Port, "port", c.Port, "TCP port of the game server (HTTPS when TLS is on and -tls-port is 0)")
	fs.StringVar(&c.TLSCert, "tls-cert", c.TLSCert, "TLS certificate chain (PEM); enables HTTPS together with -tls-key")
	fs.StringVar(&c.TLSKey, "tls-key", c.TLSKey, "TLS private key (PEM)")
	fs.IntVar(&c.TLSPort, "tls-port", c.TLSPort, "with TLS: serve HTTPS on this port and plain HTTP on -port (0 = HTTPS on -port only)")
	fs.BoolVar(&c.HTTPSRedirect, "https-redirect", c.HTTPSRedirect, "with -tls-port: plain HTTP redirects to HTTPS (false = serve the game on both)")
	fs.StringVar(&c.ACMEWebroot, "acme-webroot", c.ACMEWebroot, "directory served at /.well-known/acme-challenge/ over plain HTTP (Let's Encrypt webroot mode)")
	fs.Var(&c.HSTS, "hsts", "Strict-Transport-Security max-age sent over HTTPS (0 = off), e.g. 8760h")
	fs.Var(&c.TrustedProxies, "trusted-proxies", "comma separated IPs/CIDRs of reverse proxies whose X-Forwarded-For/-Proto are trusted")
	fs.BoolVar(&c.TrustProxyHeaders, "trust-proxy-headers", c.TrustProxyHeaders, "trust X-Forwarded-For from every peer (only behind a proxy that sets it)")
	fs.Var(&c.ReadTimeout, "read-timeout", "maximum time to read a request")
	fs.Var(&c.WriteTimeout, "write-timeout", "maximum time to write a response")
	fs.Var(&c.IdleTimeout, "idle-timeout", "keep-alive idle timeout")
	fs.Var(&c.ShutdownTimeout, "shutdown-timeout", "time open requests get to finish on shutdown")
	fs.IntVar(&c.MaxHeaderBytes, "max-header-bytes", c.MaxHeaderBytes, "maximum size of request headers in bytes")
	fs.StringVar(&c.FrameAncestors, "frame-ancestors", c.FrameAncestors, "CSP frame-ancestors sources: who may embed the game in a frame (e.g. \"'self' https://arcade.example.com\", '*')")
	fs.StringVar(&c.DataDir, "data-dir", c.DataDir, "directory for persistent data (high scores)")
	fs.StringVar(&c.WebDir, "web-dir", c.WebDir, "serve the web client from this directory instead of the embedded copy (development)")
	fs.StringVar(&c.LogLevel, "log-level", c.LogLevel, "log level: "+strings.Join(LogLevels, ", "))
	fs.StringVar(&c.LogFormat, "log-format", c.LogFormat, "log format: "+strings.Join(LogFormats, ", "))
	fs.IntVar(&c.MaxNameLength, "max-name-length", c.MaxNameLength, "maximum length of a high score name (characters)")
	fs.IntVar(&c.RateLimit, "rate-limit", c.RateLimit, "score submissions (POST) allowed per client IP and minute (0 = unlimited)")
	fs.IntVar(&c.MaxEntries, "max-entries", c.MaxEntries, "high score entries kept per difficulty and ruleset")
	fs.Var(&c.ScoreCaps, "score-caps", "maximum accepted score per ruleset, e.g. yatzy=374,maxi=649 (unlisted rulesets keep their default)")
	fs.StringVar(&c.Lang, "lang", c.Lang, "client default language: "+strings.Join(Languages, ", "))
	fs.StringVar(&c.Difficulty, "difficulty", c.Difficulty, "client default difficulty: "+strings.Join(Difficulties, ", "))
	fs.StringVar(&c.Ruleset, "ruleset", c.Ruleset, "client default ruleset: "+strings.Join(Rulesets, ", "))
	fs.StringVar(&c.View, "view", c.View, "client default view: "+strings.Join(Views, ", "))
	fs.StringVar(&c.Theme, "theme", c.Theme, "client default colour theme")
	fs.BoolVar(&c.Demo, "demo", c.Demo, "start the client in demo mode")
	fs.IntVar(&c.AttractSeconds, "attract-seconds", c.AttractSeconds, "idle seconds in the menu before the demo (attract mode) starts (0 = off)")
	fs.IntVar(&c.MusicVolume, "music-volume", c.MusicVolume, "client default music volume (0-100)")
	fs.IntVar(&c.SFXVolume, "sfx-volume", c.SFXVolume, "client default sound effect volume (0-100)")
	fs.StringVar(&c.ArcadeMode, "arcade-mode", c.ArcadeMode, "arcade launcher integration: "+strings.Join(ArcadeModes, ", "))
	fs.BoolVar(&c.Sandbox, "sandbox", c.Sandbox, "confine the process (Linux): master switch for the options below")
	fs.BoolVar(&c.Landlock, "landlock", c.Landlock, "restrict file system and TCP access with Landlock")
	fs.BoolVar(&c.Seccomp, "seccomp", c.Seccomp, "install a seccomp-bpf system call allowlist")
	fs.StringVar(&c.SeccompAction, "seccomp-action", c.SeccompAction, "what a disallowed system call does: errno (fail with EPERM), kill (kill the process), log (allow and log; for debugging)")
	fs.BoolVar(&c.DropCaps, "drop-caps", c.DropCaps, "drop all Linux capabilities after binding")
	fs.BoolVar(&c.NoNewPrivs, "no-new-privs", c.NoNewPrivs, "set PR_SET_NO_NEW_PRIVS")
	fs.BoolVar(&c.SandboxStrict, "sandbox-strict", c.SandboxStrict, "refuse to start when a sandbox mechanism is unavailable")
	fs.StringVar(&c.User, "user", c.User, "when started as root: switch to this user after binding (e.g. yay)")
	fs.StringVar(&c.Group, "group", c.Group, "group for -user (default: the user's primary group)")
}

// commandFlags are accepted only on the command line.
var commandFlags = map[string]bool{"config": true, "version": true, "print-config": true, "check-config": true, "help": true, "h": true}

func newFlagSet(c *Config, cmd *Command, cfgFile *string, out io.Writer) *flag.FlagSet {
	fs := flag.NewFlagSet("yay", flag.ContinueOnError)
	fs.SetOutput(out)
	fs.StringVar(cfgFile, "config", *cfgFile, "JSON configuration file (env "+EnvPrefix+"CONFIG; default: ./yay.json or /etc/yay/yay.json if present)")
	fs.BoolVar(&cmd.Version, "version", false, "print the version and exit")
	fs.BoolVar(&cmd.PrintConfig, "print-config", false, "print the effective configuration as JSON and exit")
	fs.BoolVar(&cmd.CheckConfig, "check-config", false, "validate the configuration and exit")
	bind(fs, c)
	fs.Usage = func() {
		fmt.Fprintf(fs.Output(), "Usage: yay [options]\n\n"+
			"YaY – Yet another Yatzi game server. Options may also be set in a JSON file\n"+
			"(-config) using the option name as key, or as environment variables %s<NAME>\n"+
			"(e.g. %sDATA_DIR). Precedence: defaults < file < environment < flags.\n\nOptions:\n", EnvPrefix, EnvPrefix)
		fs.PrintDefaults()
	}
	return fs
}

// EnvName returns the environment variable for an option name.
func EnvName(option string) string {
	return EnvPrefix + strings.ToUpper(strings.ReplaceAll(option, "-", "_"))
}

// Load builds the configuration from args (without the program name), the
// environment (os.Environ format) and the config file. Usage and flag errors
// are written to out.
func Load(args, environ []string, out io.Writer) (*Config, Command, error) {
	return load(args, environ, out, DefaultConfigFiles)
}

func load(args, environ []string, out io.Writer, defaultFiles []string) (*Config, Command, error) {
	env := map[string]string{}
	for _, kv := range environ {
		if k, v, ok := strings.Cut(kv, "="); ok && strings.HasPrefix(k, EnvPrefix) {
			env[k] = v
		}
	}

	// Pass 1: find -config (and report flag syntax errors early).
	var cmd Command
	cfgFile := env[EnvPrefix+"CONFIG"]
	scratch := Defaults()
	if err := newFlagSet(scratch, &cmd, &cfgFile, out).Parse(args); err != nil {
		return nil, cmd, err
	}
	if cfgFile == "" {
		for _, f := range defaultFiles {
			if st, err := os.Stat(f); err == nil && st.Mode().IsRegular() {
				cfgFile = f
				break
			}
		}
	}

	// Pass 2: defaults < file < env < flags.
	c := Defaults()
	if cfgFile != "" {
		if err := loadFile(c, cfgFile); err != nil {
			return nil, cmd, err
		}
	}
	cmd = Command{}
	fs := newFlagSet(c, &cmd, &cfgFile, out)
	known := map[string]bool{EnvPrefix + "CONFIG": true}
	var envErr []error
	fs.VisitAll(func(f *flag.Flag) {
		if commandFlags[f.Name] {
			return
		}
		name := EnvName(f.Name)
		known[name] = true
		if v, ok := env[name]; ok {
			if err := fs.Set(f.Name, v); err != nil {
				envErr = append(envErr, fmt.Errorf("environment %s: %w", name, err))
			}
		}
	})
	for _, k := range sortedKeys(env) {
		if !known[k] {
			envErr = append(envErr, fmt.Errorf("unknown environment variable %s", k))
		}
	}
	if len(envErr) > 0 {
		return nil, cmd, errors.Join(envErr...)
	}
	if err := fs.Parse(args); err != nil {
		return nil, cmd, err
	}
	if fs.NArg() > 0 {
		return nil, cmd, fmt.Errorf("unexpected arguments: %q", fs.Args())
	}
	c.ConfigFile = cfgFile
	if err := c.Validate(); err != nil {
		return nil, cmd, err
	}
	return c, cmd, nil
}

func loadFile(c *Config, path string) error {
	b, err := os.ReadFile(path)
	if err != nil {
		return fmt.Errorf("config file: %w", err)
	}
	dec := json.NewDecoder(bytes.NewReader(b))
	dec.DisallowUnknownFields()
	if err := dec.Decode(c); err != nil {
		return fmt.Errorf("config file %s: %w", path, err)
	}
	if dec.More() {
		return fmt.Errorf("config file %s: trailing data after the JSON object", path)
	}
	return nil
}

var (
	nameRe = regexp.MustCompile(`^[a-z0-9][a-z0-9_-]{0,31}$`)
	// a CSP source expression: keyword, scheme, or host source
	cspSourceRe = regexp.MustCompile(`^('self'|'none'|[a-z][a-z0-9+.-]*:|([a-z][a-z0-9+.-]*://)?(\*\.)?[A-Za-z0-9.-]+(:(\d{1,5}|\*))?(/[A-Za-z0-9._~/-]*)?|\*)$`)
	hostnameRe  = regexp.MustCompile(`^([A-Za-z0-9]([A-Za-z0-9-]{0,61}[A-Za-z0-9])?\.)*[A-Za-z0-9]([A-Za-z0-9-]{0,61}[A-Za-z0-9])?$`)
	accountRe   = regexp.MustCompile(`^[a-z_][a-z0-9_-]{0,31}\$?$`)
)

// Validate checks every option and returns all problems at once.
func (c *Config) Validate() error {
	var errs []error
	bad := func(format string, a ...any) { errs = append(errs, fmt.Errorf(format, a...)) }
	oneOf := func(opt, v string, allowed []string) {
		if !contains(allowed, v) {
			bad("%s: %q is not one of %s", opt, v, strings.Join(allowed, ", "))
		}
	}
	port := func(opt string, v int, zeroOK bool) {
		if (v == 0 && !zeroOK) || v < 0 || v > 65535 {
			bad("%s: %d is not a valid port", opt, v)
		}
	}
	rng := func(opt string, v, lo, hi int) {
		if v < lo || v > hi {
			bad("%s: %d is outside %d..%d", opt, v, lo, hi)
		}
	}
	dur := func(opt string, d Duration, lo, hi time.Duration) {
		if d.Duration < lo || d.Duration > hi {
			bad("%s: %s is outside %s..%s", opt, d, lo, hi)
		}
	}
	dir := func(opt, p string) bool {
		if st, err := os.Stat(p); err != nil {
			bad("%s: %v", opt, err)
			return false
		} else if !st.IsDir() {
			bad("%s: %s is not a directory", opt, p)
			return false
		}
		return true
	}

	if c.Listen != "" && net.ParseIP(strings.Trim(c.Listen, "[]")) == nil && !hostnameRe.MatchString(c.Listen) {
		bad("listen: %q is neither an IP address nor a host name", c.Listen)
	}
	port("port", c.Port, false)
	port("tls-port", c.TLSPort, true)
	if (c.TLSCert == "") != (c.TLSKey == "") {
		bad("tls-cert and tls-key must be set together")
	}
	if c.TLSEnabled() {
		for _, f := range []struct{ opt, path string }{{"tls-cert", c.TLSCert}, {"tls-key", c.TLSKey}} {
			if st, err := os.Stat(f.path); err != nil {
				bad("%s: %v", f.opt, err)
			} else if st.IsDir() {
				bad("%s: %s is a directory", f.opt, f.path)
			}
		}
	} else if c.TLSPort != 0 {
		bad("tls-port needs TLS (tls-cert and tls-key)")
	}
	if c.TLSPort != 0 && c.TLSPort == c.Port {
		bad("tls-port must differ from port")
	}
	if c.ACMEWebroot != "" {
		dir("acme-webroot", c.ACMEWebroot)
		if c.TLSEnabled() && c.TLSPort == 0 {
			bad("acme-webroot with TLS needs tls-port (challenges are answered over plain HTTP on port)")
		}
	}
	dur("hsts", c.HSTS, 0, 2*365*24*time.Hour)
	if _, err := c.TrustedProxies.Prefixes(); err != nil {
		bad("trusted-proxies: %v", err)
	}
	dur("read-timeout", c.ReadTimeout, time.Second, time.Hour)
	dur("write-timeout", c.WriteTimeout, time.Second, time.Hour)
	dur("idle-timeout", c.IdleTimeout, time.Second, 24*time.Hour)
	dur("shutdown-timeout", c.ShutdownTimeout, 0, 10*time.Minute)
	rng("max-header-bytes", c.MaxHeaderBytes, 4<<10, 1<<20)
	if strings.TrimSpace(c.FrameAncestors) == "" {
		bad("frame-ancestors: must not be empty (use 'none' to forbid framing)")
	}
	for _, src := range strings.Fields(c.FrameAncestors) {
		if !cspSourceRe.MatchString(src) {
			bad("frame-ancestors: invalid source %q", src)
		}
	}

	if strings.TrimSpace(c.DataDir) == "" {
		bad("data-dir: must not be empty")
	}
	if c.WebDir != "" && dir("web-dir", c.WebDir) {
		if _, err := os.Stat(c.WebDir + "/index.html"); err != nil {
			bad("web-dir: %q has no index.html", c.WebDir)
		}
	}
	oneOf("log-level", c.LogLevel, LogLevels)
	oneOf("log-format", c.LogFormat, LogFormats)

	rng("max-name-length", c.MaxNameLength, 1, 64)
	rng("rate-limit", c.RateLimit, 0, 100000)
	rng("max-entries", c.MaxEntries, 10, 100000)
	for _, k := range sortedKeys(c.ScoreCaps) {
		if !contains(Rulesets, k) {
			bad("score-caps: unknown ruleset %q (one of %s)", k, strings.Join(Rulesets, ", "))
		} else {
			rng("score-caps "+k, c.ScoreCaps[k], 1, 1_000_000)
		}
	}
	for _, r := range Rulesets {
		if _, ok := c.ScoreCaps[r]; !ok {
			bad("score-caps: missing a cap for ruleset %q", r)
		}
	}

	oneOf("lang", c.Lang, Languages)
	oneOf("difficulty", c.Difficulty, Difficulties)
	oneOf("ruleset", c.Ruleset, Rulesets)
	oneOf("view", c.View, Views)
	if !nameRe.MatchString(c.Theme) {
		bad("theme: %q must match %s", c.Theme, nameRe)
	}
	rng("attract-seconds", c.AttractSeconds, 0, 86400)
	rng("music-volume", c.MusicVolume, 0, 100)
	rng("sfx-volume", c.SFXVolume, 0, 100)
	oneOf("arcade-mode", c.ArcadeMode, ArcadeModes)

	oneOf("seccomp-action", c.SeccompAction, SeccompModes)
	if c.Group != "" && c.User == "" {
		bad("group needs user")
	}
	for _, u := range []struct{ opt, v string }{{"user", c.User}, {"group", c.Group}} {
		if u.v != "" && !accountRe.MatchString(u.v) {
			bad("%s: %q is not a valid account name", u.opt, u.v)
		}
	}
	return errors.Join(errs...)
}

// TLSEnabled reports whether HTTPS is configured.
func (c *Config) TLSEnabled() bool { return c.TLSCert != "" && c.TLSKey != "" }

// HTTPSPort is the port HTTPS is served on (0 = no TLS).
func (c *Config) HTTPSPort() int {
	switch {
	case !c.TLSEnabled():
		return 0
	case c.TLSPort != 0:
		return c.TLSPort
	default:
		return c.Port
	}
}

// PlainHTTP reports whether plain HTTP is served on Port.
func (c *Config) PlainHTTP() bool { return !c.TLSEnabled() || c.TLSPort != 0 }

// Addr returns the listen address for port.
func (c *Config) Addr(port int) string {
	return net.JoinHostPort(strings.Trim(c.Listen, "[]"), strconv.Itoa(port))
}

// JSON returns the configuration as indented JSON (a valid config file).
func (c *Config) JSON() []byte {
	b, _ := json.MarshalIndent(c, "", "  ")
	return append(b, '\n')
}

// ---------------------------------------------------------------------------
// option types

// Duration is a time.Duration that reads and writes Go duration strings
// ("15s", "2m") in JSON; plain JSON numbers are seconds.
type Duration struct{ time.Duration }

func (d Duration) String() string { return d.Duration.String() }

// Set implements flag.Value. A bare number means seconds.
func (d *Duration) Set(s string) error {
	s = strings.TrimSpace(s)
	if n, err := strconv.ParseFloat(s, 64); err == nil {
		d.Duration = time.Duration(n * float64(time.Second))
		return nil
	}
	v, err := time.ParseDuration(s)
	if err != nil {
		return err
	}
	d.Duration = v
	return nil
}

// MarshalJSON implements json.Marshaler.
func (d Duration) MarshalJSON() ([]byte, error) { return json.Marshal(d.String()) }

// UnmarshalJSON implements json.Unmarshaler.
func (d *Duration) UnmarshalJSON(b []byte) error {
	var s string
	if err := json.Unmarshal(b, &s); err == nil {
		return d.Set(s)
	}
	var n float64
	if err := json.Unmarshal(b, &n); err != nil {
		return fmt.Errorf("duration must be a string like \"15s\" or a number of seconds")
	}
	d.Duration = time.Duration(n * float64(time.Second))
	return nil
}

// ScoreCaps maps a ruleset id to its maximum accepted score. On the command
// line and in the environment it is "id=max,id=max"; in JSON an object.
// Both merge into the current caps, so naming one ruleset keeps the others.
type ScoreCaps map[string]int

func (s *ScoreCaps) String() string {
	if s == nil || *s == nil {
		return ""
	}
	var parts []string
	for _, k := range sortedKeys(*s) {
		parts = append(parts, fmt.Sprintf("%s=%d", k, (*s)[k]))
	}
	return strings.Join(parts, ",")
}

// Set implements flag.Value.
func (s *ScoreCaps) Set(v string) error {
	next := ScoreCaps{}
	for k, n := range *s {
		next[k] = n
	}
	for _, part := range strings.Split(v, ",") {
		if part = strings.TrimSpace(part); part == "" {
			continue
		}
		k, n, ok := strings.Cut(part, "=")
		if !ok {
			return fmt.Errorf("%q: expected ruleset=max", part)
		}
		i, err := strconv.Atoi(strings.TrimSpace(n))
		if err != nil {
			return fmt.Errorf("%q: %v", part, err)
		}
		next[strings.TrimSpace(k)] = i
	}
	*s = next
	return nil
}

// UnmarshalJSON merges a JSON object into the caps.
func (s *ScoreCaps) UnmarshalJSON(b []byte) error {
	var m map[string]int
	if err := json.Unmarshal(b, &m); err != nil {
		return fmt.Errorf("score-caps must be an object of ruleset: max score")
	}
	next := ScoreCaps{}
	for k, n := range *s {
		next[k] = n
	}
	for k, n := range m {
		next[k] = n
	}
	*s = next
	return nil
}

// CIDRList is a list of IP prefixes. On the command line and in the
// environment it is a comma separated string; in JSON an array of strings
// (a single comma separated string is accepted too). A bare IP address means
// a single host.
type CIDRList []string

func (l *CIDRList) String() string {
	if l == nil {
		return ""
	}
	return strings.Join(*l, ",")
}

// Set implements flag.Value; it replaces the whole list.
func (l *CIDRList) Set(s string) error {
	var out []string
	for _, p := range strings.Split(s, ",") {
		if p = strings.TrimSpace(p); p != "" {
			out = append(out, p)
		}
	}
	tmp := CIDRList(out)
	if _, err := tmp.Prefixes(); err != nil {
		return err
	}
	*l = tmp
	return nil
}

// UnmarshalJSON implements json.Unmarshaler.
func (l *CIDRList) UnmarshalJSON(b []byte) error {
	var s string
	if err := json.Unmarshal(b, &s); err == nil {
		return l.Set(s)
	}
	var a []string
	if err := json.Unmarshal(b, &a); err != nil {
		return fmt.Errorf("trusted-proxies must be an array of CIDR strings")
	}
	return l.Set(strings.Join(a, ","))
}

// MarshalJSON implements json.Marshaler (always an array).
func (l CIDRList) MarshalJSON() ([]byte, error) {
	if l == nil {
		return []byte("[]"), nil
	}
	return json.Marshal([]string(l))
}

// Prefixes parses the list.
func (l CIDRList) Prefixes() ([]netip.Prefix, error) {
	var out []netip.Prefix
	for _, s := range l {
		if a, err := netip.ParseAddr(s); err == nil {
			out = append(out, netip.PrefixFrom(a.Unmap(), a.Unmap().BitLen()))
			continue
		}
		p, err := netip.ParsePrefix(s)
		if err != nil {
			return nil, fmt.Errorf("%q is not an IP address or CIDR prefix", s)
		}
		if p.Addr().Is4In6() {
			if p.Bits() < 96 {
				return nil, fmt.Errorf("%q mixes IPv4-mapped addresses with a prefix shorter than /96", s)
			}
			p = netip.PrefixFrom(p.Addr().Unmap(), p.Bits()-96)
		}
		out = append(out, p.Masked())
	}
	return out, nil
}

func contains(list []string, v string) bool {
	for _, s := range list {
		if s == v {
			return true
		}
	}
	return false
}

func sortedKeys[V any](m map[string]V) []string {
	k := make([]string, 0, len(m))
	for s := range m {
		k = append(k, s)
	}
	sort.Strings(k)
	return k
}
