package config

import (
	"encoding/json"
	"errors"
	"flag"
	"io"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"
)

// ld loads without the default config files (./yay.json, /etc/yay/yay.json)
// so the host cannot influence the tests.
func ld(t *testing.T, args, env []string) (*Config, Command, error) {
	t.Helper()
	return load(args, env, io.Discard, nil)
}

func writeFile(t *testing.T, content string) string {
	t.Helper()
	p := filepath.Join(t.TempDir(), "yay.json")
	if err := os.WriteFile(p, []byte(content), 0o600); err != nil {
		t.Fatal(err)
	}
	return p
}

func TestDefaultsValid(t *testing.T) {
	c, cmd, err := ld(t, nil, nil)
	if err != nil {
		t.Fatal(err)
	}
	if cmd.Version || cmd.PrintConfig || cmd.CheckConfig {
		t.Fatal("no command expected")
	}
	if c.Listen != "127.0.0.1" || c.Port != 8080 || c.DataDir != "data" || c.View != "3d" || c.Ruleset != "yatzy" ||
		c.Difficulty != "normal" || c.Lang != "en" || !c.Sandbox || c.MaxNameLength != 16 || c.MaxEntries != 200 {
		t.Fatalf("unexpected defaults: %+v", c)
	}
	want := map[string]int{"yatzy": 374, "forced": 374, "yahtzee": 1575, "maxi": 649, "triple": 2244, "generala": 370}
	for k, v := range want {
		if c.ScoreCaps[k] != v {
			t.Errorf("cap %s = %d, want %d", k, c.ScoreCaps[k], v)
		}
	}
	if c.Addr(c.Port) != "127.0.0.1:8080" || c.HTTPSPort() != 0 || !c.PlainHTTP() {
		t.Fatal(c.Addr(c.Port))
	}
}

func TestPrecedence(t *testing.T) {
	file := writeFile(t, `{"port": 9000, "log-level": "debug", "music-volume": 10, "lang": "sv",
		"trusted-proxies": ["10.0.0.0/8"], "read-timeout": "5s", "score-caps": {"maxi": 700}, "demo": true}`)
	env := []string{"YAY_PORT=9100", "YAY_MUSIC_VOLUME=20", "YAY_SCORE_CAPS=triple=3000", "PATH=/bin"}
	c, _, err := ld(t, []string{"-config", file, "-port", "9200", "-ruleset", "maxi"}, env)
	if err != nil {
		t.Fatal(err)
	}
	if c.Port != 9200 || c.Ruleset != "maxi" {
		t.Errorf("flag must win: port %d", c.Port)
	}
	if c.MusicVolume != 20 {
		t.Errorf("env must beat file: music %d", c.MusicVolume)
	}
	if c.LogLevel != "debug" || c.Lang != "sv" || !c.Demo {
		t.Errorf("file values lost: %+v", c)
	}
	if c.ReadTimeout.Duration != 5*time.Second || len(c.TrustedProxies) != 1 {
		t.Errorf("typed file values: %v %v", c.ReadTimeout, c.TrustedProxies)
	}
	if c.ScoreCaps["maxi"] != 700 || c.ScoreCaps["triple"] != 3000 || c.ScoreCaps["yatzy"] != 374 {
		t.Errorf("score caps must merge: %v", c.ScoreCaps)
	}
	if c.ConfigFile != file {
		t.Errorf("config file %q", c.ConfigFile)
	}
}

func TestConfigFileDiscovery(t *testing.T) {
	file := writeFile(t, `{"port": 9300}`)
	c, _, err := ld(t, nil, []string{"YAY_CONFIG=" + file})
	if err != nil || c.Port != 9300 {
		t.Fatal(c, err)
	}
	// default locations: the first existing file wins
	other := writeFile(t, `{"port": 9400}`)
	c, _, err = load(nil, nil, io.Discard, []string{"/nonexistent/yay.json", other, file})
	if err != nil || c.Port != 9400 || c.ConfigFile != other {
		t.Fatal(c, err)
	}
	// an explicit -config is never replaced by a default file
	if _, _, err := load([]string{"-config", "/nonexistent/x.json"}, nil, io.Discard, []string{other}); err == nil {
		t.Fatal("missing explicit config file must fail")
	}
}

func TestTLSPorts(t *testing.T) {
	dir := t.TempDir()
	cert, key := filepath.Join(dir, "c.pem"), filepath.Join(dir, "k.pem")
	_ = os.WriteFile(cert, []byte("x"), 0o600)
	_ = os.WriteFile(key, []byte("x"), 0o600)
	c, _, err := ld(t, []string{"-tls-cert", cert, "-tls-key", key}, nil)
	if err != nil || c.HTTPSPort() != 8080 || c.PlainHTTP() {
		t.Fatal(c, err)
	}
	c, _, err = ld(t, []string{"-tls-cert", cert, "-tls-key", key, "-port", "8080", "-tls-port", "8443", "-acme-webroot", dir}, nil)
	if err != nil || c.HTTPSPort() != 8443 || !c.PlainHTTP() {
		t.Fatal(c, err)
	}
	if _, _, err := ld(t, []string{"-tls-cert", cert, "-tls-key", key, "-acme-webroot", dir}, nil); err == nil {
		t.Fatal("acme-webroot with TLS on the only port must fail")
	}
}

func TestRejects(t *testing.T) {
	cases := map[string]struct {
		file string
		args []string
		env  []string
	}{
		"unknown file key":   {file: `{"prot": 1}`},
		"trailing data":      {file: `{"port": 1} {}`},
		"wrong type":         {file: `{"port": "x"}`},
		"bad caps type":      {file: `{"score-caps": [1]}`},
		"unknown env":        {env: []string{"YAY_PROT=1"}},
		"bad env value":      {env: []string{"YAY_SANDBOX=maybe"}},
		"bad port":           {args: []string{"-port", "70000"}},
		"zero port":          {args: []string{"-port", "0"}},
		"bad difficulty":     {args: []string{"-difficulty", "medium"}},
		"underscore diff":    {args: []string{"-difficulty", "super_easy"}},
		"bad ruleset":        {args: []string{"-ruleset", "poker"}},
		"bad view":           {args: []string{"-view", "4d"}},
		"bad language":       {args: []string{"-lang", "de"}},
		"bad volume":         {args: []string{"-music-volume", "101"}},
		"bad sfx volume":     {args: []string{"-sfx-volume", "-1"}},
		"bad attract":        {args: []string{"-attract-seconds", "-5"}},
		"bad theme":          {args: []string{"-theme", "../x"}},
		"bad log level":      {args: []string{"-log-level", "verbose"}},
		"bad log format":     {args: []string{"-log-format", "xml"}},
		"bad cidr":           {args: []string{"-trusted-proxies", "10.0.0.0/33"}},
		"half tls":           {args: []string{"-tls-cert", "/nonexistent"}},
		"tls port sans tls":  {args: []string{"-tls-port", "8443"}},
		"bad frame ancestor": {args: []string{"-frame-ancestors", "'self'; script-src *"}},
		"empty frame anc":    {args: []string{"-frame-ancestors", " "}},
		"empty data dir":     {args: []string{"-data-dir", " "}},
		"missing web dir":    {args: []string{"-web-dir", "/nonexistent/web"}},
		"bad listen":         {args: []string{"-listen", "not a host!"}},
		"extra args":         {args: []string{"stray"}},
		"bad duration":       {args: []string{"-read-timeout", "1ms"}},
		"bad hsts":           {args: []string{"-hsts", "-1s"}},
		"group sans user":    {args: []string{"-group", "yay"}},
		"bad user":           {args: []string{"-user", "Root!"}},
		"bad arcade mode":    {args: []string{"-arcade-mode", "maybe"}},
		"bad seccomp action": {args: []string{"-seccomp-action", "allow"}},
		"bad name length":    {args: []string{"-max-name-length", "0"}},
		"bad max entries":    {args: []string{"-max-entries", "5"}},
		"bad rate limit":     {args: []string{"-rate-limit", "-1"}},
		"unknown cap":        {args: []string{"-score-caps", "poker=100"}},
		"zero cap":           {args: []string{"-score-caps", "yatzy=0"}},
		"malformed cap":      {args: []string{"-score-caps", "yatzy"}},
		"bad acme webroot":   {args: []string{"-acme-webroot", "/nonexistent"}},
	}
	for name, tc := range cases {
		t.Run(name, func(t *testing.T) {
			args := tc.args
			if tc.file != "" {
				args = append([]string{"-config", writeFile(t, tc.file)}, args...)
			}
			if _, _, err := ld(t, args, tc.env); err == nil {
				t.Fatal("expected an error")
			}
		})
	}
}

func TestAllErrorsReported(t *testing.T) {
	_, _, err := ld(t, []string{"-port", "0", "-lang", "de", "-view", "4d"}, nil)
	if err == nil {
		t.Fatal("expected errors")
	}
	for _, want := range []string{"port", "lang", "view"} {
		if !strings.Contains(err.Error(), want) {
			t.Errorf("error lacks %q: %v", want, err)
		}
	}
}

func TestCommands(t *testing.T) {
	_, cmd, err := ld(t, []string{"-version"}, nil)
	if err != nil || !cmd.Version {
		t.Fatal(cmd, err)
	}
	_, cmd, err = ld(t, []string{"-print-config", "-check-config"}, nil)
	if err != nil || !cmd.PrintConfig || !cmd.CheckConfig {
		t.Fatal(cmd, err)
	}
	if _, _, err := ld(t, []string{"-h"}, nil); !errors.Is(err, flag.ErrHelp) {
		t.Fatal(err)
	}
	if _, _, err := ld(t, nil, []string{"YAY_VERSION=1"}); err == nil {
		t.Fatal("commands are flags only, not environment variables")
	}
}

// -print-config output must be a valid config file that reproduces the
// configuration, and every option must be settable through env and JSON.
func TestPrintConfigRoundTrip(t *testing.T) {
	c, _, err := ld(t, []string{"-port", "9999", "-trusted-proxies", "127.0.0.1/32,::1/128", "-difficulty", "insane",
		"-score-caps", "maxi=650", "-hsts", "0"}, nil)
	if err != nil {
		t.Fatal(err)
	}
	file := writeFile(t, string(c.JSON()))
	c2, _, err := ld(t, []string{"-config", file}, nil)
	if err != nil {
		t.Fatal(err)
	}
	c2.ConfigFile = ""
	a, b := string(c.JSON()), string(c2.JSON())
	if a != b {
		t.Fatalf("round trip differs:\n%s\n%s", a, b)
	}
	var keys map[string]any
	_ = json.Unmarshal(c.JSON(), &keys)
	fs := flag.NewFlagSet("x", flag.ContinueOnError)
	bind(fs, Defaults())
	fs.VisitAll(func(f *flag.Flag) {
		if _, ok := keys[f.Name]; !ok {
			t.Errorf("flag -%s has no JSON key", f.Name)
		}
	})
	if len(keys) != countFlags(fs) {
		t.Errorf("%d JSON keys but %d flags", len(keys), countFlags(fs))
	}
}

func countFlags(fs *flag.FlagSet) int {
	n := 0
	fs.VisitAll(func(*flag.Flag) { n++ })
	return n
}

func TestEnvEveryType(t *testing.T) {
	env := []string{"YAY_LISTEN=::1", "YAY_IDLE_TIMEOUT=90", "YAY_TRUSTED_PROXIES=127.0.0.1", "YAY_DEMO=true",
		"YAY_FRAME_ANCESTORS='self' https://arcade.example:8080", "YAY_DROP_CAPS=false"}
	c, _, err := ld(t, nil, env)
	if err != nil {
		t.Fatal(err)
	}
	if c.Listen != "::1" || c.IdleTimeout.Duration != 90*time.Second || !c.Demo || c.DropCaps ||
		c.Addr(8080) != "[::1]:8080" || !strings.Contains(c.FrameAncestors, "arcade") {
		t.Fatalf("%+v", c)
	}
}
