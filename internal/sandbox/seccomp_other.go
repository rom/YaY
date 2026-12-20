//go:build linux && !amd64 && !arm64

package sandbox

import "errors"

func applySeccomp(SeccompAction) error {
	return errors.New("seccomp filter not implemented for this architecture")
}
