//go:build linux && arm64

package sandbox

import "golang.org/x/sys/unix"

const (
	auditArch = unix.AUDIT_ARCH_AARCH64
	x32Bit    = 0
)

// allowedArch are arm64-only system calls (fstatat is newfstatat on amd64).
var allowedArch = []uintptr{unix.SYS_FSTATAT}
