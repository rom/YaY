//go:build linux && amd64

package sandbox

import "golang.org/x/sys/unix"

const (
	auditArch = unix.AUDIT_ARCH_X86_64
	x32Bit    = 0x40000000 // __X32_SYSCALL_BIT
)

// allowedArch are amd64-only variants of allowed system calls (arm64 only
// has the *at / p* forms).
var allowedArch = []uintptr{
	unix.SYS_EPOLL_WAIT, unix.SYS_NEWFSTATAT, unix.SYS_STAT, unix.SYS_LSTAT, unix.SYS_ACCEPT,
	unix.SYS_OPEN, unix.SYS_RENAME, unix.SYS_UNLINK, unix.SYS_MKDIR, unix.SYS_READLINK,
	unix.SYS_ACCESS, unix.SYS_PIPE, unix.SYS_ARCH_PRCTL, unix.SYS_TIME,
}
