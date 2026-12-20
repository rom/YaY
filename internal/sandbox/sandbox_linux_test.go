//go:build linux

package sandbox

import (
	"bufio"
	"errors"
	"fmt"
	"io"
	"log/slog"
	"net"
	"net/http"
	"os"
	"os/exec"
	"path/filepath"
	"syscall"
	"testing"
	"time"
)

// The sandbox is irreversible, so it is exercised in a child process: the
// test binary re-executes itself with SANDBOX_CHILD set.
func TestMain(m *testing.M) {
	if os.Getenv("SANDBOX_CHILD") != "" {
		os.Exit(child())
	}
	os.Exit(m.Run())
}

// child applies the full sandbox, then checks that a web server still works
// and that forbidden operations fail. The exit code tells the parent which
// check failed.
func child() int {
	allowed := os.Getenv("SANDBOX_ALLOWED")
	ln, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		return 10
	}
	port := ln.Addr().(*net.TCPAddr).Port
	rep, err := Apply(Options{
		NoNewPrivs: true, Landlock: true, Seccomp: true, DropCaps: true,
		ReadWrite: []string{allowed}, BindPorts: []int{port},
		Log: slog.New(slog.NewTextHandler(io.Discard, nil)),
	})
	if errors.Is(err, errCgo) {
		return 77
	}
	if err != nil {
		return 11
	}
	// the allowed directory: atomic write via temp file + rename must work
	tmp := filepath.Join(allowed, "x.tmp")
	if err := os.WriteFile(tmp, []byte("x"), 0o600); err != nil {
		return 12
	}
	if err := os.Rename(tmp, filepath.Join(allowed, "ok")); err != nil {
		return 12
	}
	if rep.LandlockABI > 0 {
		// everything else is hidden
		if _, err := os.ReadFile("/etc/hostname"); err == nil {
			return 13
		}
	}
	if rep.Seccomp {
		// no programs can be started
		if err := exec.Command("/bin/true").Run(); err == nil {
			return 14
		}
		if err := syscall.Setuid(0); err == nil && os.Getuid() != 0 {
			return 15
		}
		// no netlink or raw sockets
		if fd, err := syscall.Socket(syscall.AF_NETLINK, syscall.SOCK_RAW, 0); err == nil {
			syscall.Close(fd)
			return 16
		}
	}
	// the listener still serves HTTP (goroutines, netpoller, new threads);
	// the parent sends one request and the handler ends the child
	fmt.Printf("%d\n", port)
	srv := &http.Server{Handler: http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		_, _ = io.WriteString(w, "sandboxed ok")
		w.(http.Flusher).Flush()
		go func() { time.Sleep(50 * time.Millisecond); os.Exit(0) }()
	})}
	_ = srv.Serve(ln)
	return 18
}

func TestSandboxInChild(t *testing.T) {
	dir := t.TempDir()
	cmd := exec.Command(os.Args[0], "-test.run=^$")
	cmd.Env = append(os.Environ(), "SANDBOX_CHILD=1", "SANDBOX_ALLOWED="+dir)
	out, err := cmd.StdoutPipe()
	if err != nil {
		t.Fatal(err)
	}
	if err := cmd.Start(); err != nil {
		t.Fatal(err)
	}
	var port int
	if _, err := fmt.Fscanf(bufio.NewReader(out), "%d\n", &port); err == nil {
		resp, err := http.Get(fmt.Sprintf("http://127.0.0.1:%d/", port))
		if err != nil {
			t.Errorf("sandboxed server did not answer: %v", err)
		} else {
			body, _ := io.ReadAll(resp.Body)
			resp.Body.Close()
			if string(body) != "sandboxed ok" {
				t.Errorf("unexpected body %q", body)
			}
		}
	}
	err = cmd.Wait()
	code := 0
	if ee, ok := err.(*exec.ExitError); ok {
		code = ee.ExitCode()
	} else if err != nil {
		t.Fatal(err)
	}
	switch code {
	case 0:
	case 77:
		t.Skip("test binary built with cgo (e.g. -race); run with CGO_ENABLED=0")
	default:
		t.Fatalf("sandbox child failed with code %d", code)
	}
	if _, err := os.Stat(filepath.Join(dir, "ok")); err != nil {
		t.Fatal("child could not write to allowed dir")
	}
}

func TestFilterShape(t *testing.T) {
	for _, a := range []SeccompAction{ActionErrno, ActionKill, ActionLog} {
		f := buildFilter(a)
		if len(f) < 50 || len(f) > 4096 {
			t.Fatalf("filter length %d", len(f))
		}
		if f[len(f)-1].Code != bpfRetK || f[len(f)-1].K != defaultAction(a) {
			t.Fatalf("last instruction must return the default action, got %+v", f[len(f)-1])
		}
		if f[2].K != 0x80000000 { // SECCOMP_RET_KILL_PROCESS for foreign arch
			t.Fatalf("foreign architectures must be killed: %+v", f[2])
		}
	}
	allowed := map[uintptr]bool{}
	for _, nr := range AllowedSyscalls() {
		allowed[nr] = true
	}
	for _, must := range []uintptr{syscall.SYS_READ, syscall.SYS_WRITE, syscall.SYS_FUTEX, syscall.SYS_ACCEPT4, syscall.SYS_EPOLL_PWAIT, syscall.SYS_OPENAT} {
		if !allowed[must] {
			t.Errorf("syscall %d must be allowed", must)
		}
	}
	for _, never := range []uintptr{syscall.SYS_EXECVE, syscall.SYS_PTRACE, syscall.SYS_MOUNT, syscall.SYS_SETUID, syscall.SYS_CONNECT, syscall.SYS_IOCTL, syscall.SYS_UNSHARE} {
		if allowed[never] {
			t.Errorf("syscall %d must not be allowed", never)
		}
	}
}
