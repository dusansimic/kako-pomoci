// Package version holds the build version. The linker sets it with
// -ldflags "-X <module>/internal/version.Version=v1.2.3".
package version

// Version is the build version string.
var Version = "dev"
