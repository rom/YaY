// Package web holds the browser client, embedded into the server binary.
//
// The patterns name files (names with a dot) at depths 1 to 4 instead of
// whole directories: a directory pattern fails the build while a directory
// is still empty, a file pattern does not. embed_test.go checks that every
// file on disk that the server would serve really is embedded, so a deeper
// directory or a file without an extension cannot be forgotten silently.
// The static handler refuses to serve embed.go, hidden files and
// *.test.mjs files.
package web

import "embed"

// FS is the embedded client; index.html is at its root.
//
//go:embed *.* */*.* */*/*.* */*/*/*.*
var FS embed.FS
