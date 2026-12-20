# YaY – Yet another Yatzi: build helpers.
VERSION ?= $(shell git describe --tags --always --dirty 2>/dev/null || echo dev)
BIN     := bin/yay
GOFLAGS := -trimpath -buildvcs=false
LDFLAGS := -s -w -X main.version=$(VERSION)
PORT    ?= 8080
CERTDIR ?= tls
SUDO    := $(shell [ "$$(id -u)" = 0 ] || echo sudo)

# The release binary is built without cgo: the sandbox needs
# syscall.AllThreadsSyscall, which only works in cgo-free binaries, and the
# result is a fully static executable. The race detector needs cgo, so
# 'make test' enables cgo for the race run and then runs the sandbox tests
# once more without it.

.PHONY: all build run test gotest jstest vet lint fmt certs install uninstall screenshots clean

all: build

build:
	CGO_ENABLED=0 go build $(GOFLAGS) -ldflags '$(LDFLAGS)' -o $(BIN) ./cmd/yay

# serve the client from ./web (edits show up without rebuilding)
run: build
	$(BIN) -port $(PORT) -web-dir web -data-dir data -log-level debug

test: gotest
	@if command -v node >/dev/null; then $(MAKE) --no-print-directory jstest; else echo "node not installed, skipping JS tests"; fi

# the race detector needs cgo; without a C compiler the plain run is used
gotest:
	@if CGO_ENABLED=1 go env CC >/dev/null 2>&1 && command -v "$$(CGO_ENABLED=1 go env CC)" >/dev/null; then \
		CGO_ENABLED=1 go test -race ./...; else echo "no C compiler: running without -race"; go test ./...; fi
	CGO_ENABLED=0 go test -count=1 ./internal/sandbox

# rules engine and AI tests (Node 18+)
jstest:
	@set -- web/js/engine/*.test.mjs; if [ -e "$$1" ]; then node --test "$$@"; else echo "no JS tests found"; fi

# also vet for arm64 and macOS, so Linux/arch specific code stays behind
# build tags
vet:
	go vet ./...
	GOARCH=arm64 go vet ./...
	GOOS=darwin GOARCH=arm64 go vet ./...

lint: vet
	@out=$$(gofmt -l cmd internal web); if [ -n "$$out" ]; then echo "gofmt needed:"; echo "$$out"; exit 1; fi
	@if command -v shellcheck >/dev/null; then shellcheck scripts/*.sh deploy/selinux/build.sh; \
	else echo "shellcheck not installed, skipping shell lint"; fi

fmt:
	gofmt -w cmd internal web

certs:
	scripts/gen-selfsigned-cert.sh -o $(CERTDIR)

install: build
	$(SUDO) scripts/install.sh -b $(BIN)

uninstall:
	$(SUDO) scripts/install.sh --uninstall

# README screenshots (needs node and a browser; see scripts/screenshots.mjs)
screenshots: build
	node scripts/screenshots.mjs

clean:
	rm -f $(BIN)
	-rmdir bin 2>/dev/null
