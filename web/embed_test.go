package web

import (
	"io/fs"
	"os"
	"strings"
	"testing"
)

// TestEverythingEmbedded compares the embedded FS with the web directory on
// disk: every file the server would serve must be in the binary.
func TestEverythingEmbedded(t *testing.T) {
	if _, err := fs.Stat(FS, "index.html"); err != nil {
		t.Fatalf("index.html is not embedded: %v", err)
	}
	err := fs.WalkDir(os.DirFS("."), ".", func(p string, d fs.DirEntry, err error) error {
		if err != nil {
			return err
		}
		base := d.Name()
		if p != "." && (strings.HasPrefix(base, ".") || strings.HasPrefix(base, "_")) {
			if d.IsDir() {
				return fs.SkipDir
			}
			return nil
		}
		if d.IsDir() || !d.Type().IsRegular() || strings.HasSuffix(p, ".go") {
			return nil
		}
		if _, err := fs.Stat(FS, p); err != nil {
			t.Errorf("%s exists on disk but is not embedded (extend the go:embed patterns in embed.go)", p)
		}
		return nil
	})
	if err != nil {
		t.Fatal(err)
	}
}
