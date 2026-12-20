//go:build linux && (amd64 || arm64)

package sandbox

import (
	"fmt"
	"sort"
	"unsafe"

	"golang.org/x/sys/unix"
)

// Classic BPF opcodes.
const (
	bpfLdWAbs = 0x20 // BPF_LD | BPF_W | BPF_ABS
	bpfJeqK   = 0x15 // BPF_JMP | BPF_JEQ | BPF_K
	bpfJgeK   = 0x35 // BPF_JMP | BPF_JGE | BPF_K
	bpfJsetK  = 0x45 // BPF_JMP | BPF_JSET | BPF_K
	bpfRetK   = 0x06 // BPF_RET | BPF_K

	offNr   = 0  // offsetof(struct seccomp_data, nr)
	offArch = 4  // offsetof(struct seccomp_data, arch)
	offArg0 = 16 // offsetof(struct seccomp_data, args[0]), low word (little endian)
)

// allowedCommon are the system calls a running Go HTTP(S) server needs on
// both architectures: the Go runtime (threads, memory, signals, timers,
// netpoller), accepting and serving TCP connections, reading the TLS
// certificate on reload and atomically rewriting the score table. Calls
// made only during start-up (before the filter is loaded) are not listed.
//
// clone and socket are not listed here: they get argument checks (threads
// only; AF_INET/AF_INET6/AF_UNIX only).
var allowedCommon = []uintptr{
	// runtime: memory
	unix.SYS_MMAP, unix.SYS_MUNMAP, unix.SYS_MADVISE, unix.SYS_MPROTECT, unix.SYS_MINCORE,
	// runtime: threads, scheduling, futexes
	unix.SYS_FUTEX, unix.SYS_SCHED_YIELD, unix.SYS_SCHED_GETAFFINITY, unix.SYS_GETTID,
	unix.SYS_GETPID, unix.SYS_TGKILL, unix.SYS_EXIT, unix.SYS_EXIT_GROUP, unix.SYS_SET_ROBUST_LIST,
	unix.SYS_RSEQ, unix.SYS_RESTART_SYSCALL,
	// runtime: signals
	unix.SYS_RT_SIGACTION, unix.SYS_RT_SIGPROCMASK, unix.SYS_RT_SIGRETURN, unix.SYS_SIGALTSTACK,
	// runtime: time and timers
	unix.SYS_CLOCK_GETTIME, unix.SYS_CLOCK_GETRES, unix.SYS_CLOCK_NANOSLEEP, unix.SYS_NANOSLEEP,
	unix.SYS_GETTIMEOFDAY, unix.SYS_TIMER_CREATE, unix.SYS_TIMER_SETTIME, unix.SYS_TIMER_DELETE,
	// runtime: netpoller
	unix.SYS_EPOLL_CREATE1, unix.SYS_EPOLL_CTL, unix.SYS_EPOLL_PWAIT, unix.SYS_EVENTFD2, unix.SYS_PIPE2,
	// misc process information
	unix.SYS_GETRANDOM, unix.SYS_UNAME, unix.SYS_GETUID, unix.SYS_GETEUID, unix.SYS_GETGID,
	unix.SYS_GETEGID, unix.SYS_GETRLIMIT, unix.SYS_PRLIMIT64, unix.SYS_GETCWD, unix.SYS_CAPGET,
	// file descriptors
	unix.SYS_READ, unix.SYS_WRITE, unix.SYS_READV, unix.SYS_WRITEV, unix.SYS_PREAD64,
	unix.SYS_PWRITE64, unix.SYS_CLOSE, unix.SYS_FCNTL, unix.SYS_LSEEK, unix.SYS_FSTAT,
	unix.SYS_DUP3, unix.SYS_SENDFILE, unix.SYS_SPLICE,
	// files: reading web files and certificates, writing the score table
	unix.SYS_OPENAT, unix.SYS_GETDENTS64, unix.SYS_READLINKAT, unix.SYS_STATX,
	unix.SYS_FACCESSAT, unix.SYS_FACCESSAT2, unix.SYS_FSYNC, unix.SYS_FDATASYNC,
	unix.SYS_RENAMEAT, unix.SYS_RENAMEAT2, unix.SYS_UNLINKAT, unix.SYS_MKDIRAT, unix.SYS_FCHMOD,
	unix.SYS_FCHMODAT, unix.SYS_FTRUNCATE,
	// sockets (socket itself is argument checked)
	unix.SYS_ACCEPT4, unix.SYS_BIND, unix.SYS_LISTEN, unix.SYS_GETSOCKNAME, unix.SYS_GETPEERNAME,
	unix.SYS_SETSOCKOPT, unix.SYS_GETSOCKOPT, unix.SYS_SENDTO, unix.SYS_RECVFROM,
	unix.SYS_SENDMSG, unix.SYS_RECVMSG, unix.SYS_SHUTDOWN,
}

// AllowedSyscalls returns the sorted, de-duplicated allowlist (without the
// argument-checked clone and socket).
func AllowedSyscalls() []uintptr {
	seen := map[uintptr]bool{}
	var out []uintptr
	for _, nr := range append(append([]uintptr{}, allowedCommon...), allowedArch...) {
		if !seen[nr] {
			seen[nr] = true
			out = append(out, nr)
		}
	}
	sort.Slice(out, func(i, j int) bool { return out[i] < out[j] })
	return out
}

func defaultAction(a SeccompAction) uint32 {
	switch a {
	case ActionKill:
		return unix.SECCOMP_RET_KILL_PROCESS
	case ActionLog:
		return unix.SECCOMP_RET_LOG
	default:
		return unix.SECCOMP_RET_ERRNO | uint32(unix.EPERM)
	}
}

func buildFilter(action SeccompAction) []unix.SockFilter {
	deny := defaultAction(action)
	allow := uint32(unix.SECCOMP_RET_ALLOW)
	stmt := func(code uint16, k uint32) unix.SockFilter { return unix.SockFilter{Code: code, K: k} }
	jump := func(code uint16, k uint32, jt, jf uint8) unix.SockFilter {
		return unix.SockFilter{Code: code, K: k, Jt: jt, Jf: jf}
	}

	f := []unix.SockFilter{
		// foreign architectures (e.g. 32-bit compat entry points) are killed
		stmt(bpfLdWAbs, offArch),
		jump(bpfJeqK, auditArch, 1, 0),
		stmt(bpfRetK, unix.SECCOMP_RET_KILL_PROCESS),
		stmt(bpfLdWAbs, offNr),
	}
	if x32Bit != 0 {
		// the x32 ABI shares AUDIT_ARCH_X86_64; reject it by number
		f = append(f, jump(bpfJgeK, x32Bit, 0, 1), stmt(bpfRetK, deny))
	}
	f = append(f,
		// clone3 cannot be argument checked (flags live in memory): ENOSYS
		// makes callers fall back to clone
		jump(bpfJeqK, uint32(unix.SYS_CLONE3), 0, 1),
		stmt(bpfRetK, unix.SECCOMP_RET_ERRNO|uint32(unix.ENOSYS)),
		// clone: only new threads (CLONE_THREAD), never new processes
		jump(bpfJeqK, uint32(unix.SYS_CLONE), 0, 4),
		stmt(bpfLdWAbs, offArg0),
		jump(bpfJsetK, unix.CLONE_THREAD, 0, 1),
		stmt(bpfRetK, allow),
		stmt(bpfRetK, deny),
		// socket: IPv4, IPv6 and unix domain only
		jump(bpfJeqK, uint32(unix.SYS_SOCKET), 0, 6),
		stmt(bpfLdWAbs, offArg0),
		jump(bpfJeqK, unix.AF_INET, 2, 0),
		jump(bpfJeqK, unix.AF_INET6, 1, 0),
		jump(bpfJeqK, unix.AF_UNIX, 0, 1),
		stmt(bpfRetK, allow),
		stmt(bpfRetK, deny),
	)
	for _, nr := range AllowedSyscalls() {
		f = append(f, jump(bpfJeqK, uint32(nr), 0, 1), stmt(bpfRetK, allow))
	}
	return append(f, stmt(bpfRetK, deny))
}

func applySeccomp(action SeccompAction) error {
	f := buildFilter(action)
	prog := unix.SockFprog{Len: uint16(len(f)), Filter: &f[0]}
	r, _, e := unix.Syscall(unix.SYS_SECCOMP, unix.SECCOMP_SET_MODE_FILTER, unix.SECCOMP_FILTER_FLAG_TSYNC, uintptr(unsafe.Pointer(&prog)))
	if e != 0 {
		return fmt.Errorf("seccomp: %w", e)
	}
	if r != 0 {
		return fmt.Errorf("seccomp: thread %d could not be synchronised", r)
	}
	return nil
}
