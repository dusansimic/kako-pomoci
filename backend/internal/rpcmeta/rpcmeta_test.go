package rpcmeta_test

import (
	"strings"
	"testing"

	"google.golang.org/protobuf/reflect/protoreflect"
	"google.golang.org/protobuf/reflect/protoregistry"
	"google.golang.org/protobuf/types/descriptorpb"

	kakopomociv1 "github.com/dusansimic/kako-pomoci/backend/gen/kakopomoci/v1"
	"github.com/dusansimic/kako-pomoci/backend/internal/rpcmeta"
)

// eachMethod calls fn for every method of every kakopomoci.v1 service.
func eachMethod(t *testing.T, fn func(procedure string, md protoreflect.MethodDescriptor)) {
	t.Helper()

	count := 0

	protoregistry.GlobalFiles.RangeFilesByPackage("kakopomoci.v1", func(fd protoreflect.FileDescriptor) bool {
		for i := range fd.Services().Len() {
			svc := fd.Services().Get(i)
			for j := range svc.Methods().Len() {
				md := svc.Methods().Get(j)
				count++

				fn("/"+string(svc.FullName())+"/"+string(md.Name()), md)
			}
		}

		return true
	})

	if count == 0 {
		t.Fatal("no methods found in the registry")
	}
}

func TestEveryMethodHasRequiredRole(t *testing.T) {
	t.Parallel()

	eachMethod(t, func(procedure string, _ protoreflect.MethodDescriptor) {
		role, ok := rpcmeta.RequiredRole(procedure)
		if !ok || role == kakopomociv1.RequiredRole_REQUIRED_ROLE_UNSPECIFIED {
			t.Errorf("%s: missing required_role", procedure)
		}
	})
}

func TestReadOnlyMethodsHaveNoSideEffects(t *testing.T) {
	t.Parallel()

	eachMethod(t, func(procedure string, md protoreflect.MethodDescriptor) {
		name := string(md.Name())
		readOnly := name == "Me" ||
			strings.HasPrefix(name, "List") ||
			strings.HasPrefix(name, "Get") ||
			strings.HasPrefix(name, "Search")

		opts, _ := md.Options().(*descriptorpb.MethodOptions)
		got := opts.GetIdempotencyLevel()

		if readOnly && got != descriptorpb.MethodOptions_NO_SIDE_EFFECTS {
			t.Errorf("%s: read-only method must be NO_SIDE_EFFECTS, got %v", procedure, got)
		}

		if !readOnly && got == descriptorpb.MethodOptions_NO_SIDE_EFFECTS {
			t.Errorf("%s: write method must not be NO_SIDE_EFFECTS", procedure)
		}
	})
}

func TestRequiredRole(t *testing.T) {
	t.Parallel()

	const unspecified = kakopomociv1.RequiredRole_REQUIRED_ROLE_UNSPECIFIED

	tests := []struct {
		procedure string
		want      kakopomociv1.RequiredRole
		wantOK    bool
	}{
		{"/kakopomoci.v1.AuthService/Login", kakopomociv1.RequiredRole_REQUIRED_ROLE_PUBLIC, true},
		{"/kakopomoci.v1.AuthService/Me", kakopomociv1.RequiredRole_REQUIRED_ROLE_ANY_USER, true},
		{"/kakopomoci.v1.EmergencyService/Create", kakopomociv1.RequiredRole_REQUIRED_ROLE_COORDINATOR, true},
		{"/kakopomoci.v1.SupplyService/MergeItems", kakopomociv1.RequiredRole_REQUIRED_ROLE_ADMIN, true},
		{"/kakopomoci.v1.AdminService/ListUsers", kakopomociv1.RequiredRole_REQUIRED_ROLE_ADMIN, true},
		{"/kakopomoci.v1.PublicService/ListEmergencies", kakopomociv1.RequiredRole_REQUIRED_ROLE_PUBLIC, true},
		{"/kakopomoci.v1.MetaService/GetVersion", kakopomociv1.RequiredRole_REQUIRED_ROLE_PUBLIC, true},
		{"/kakopomoci.v1.AuthService/Nope", unspecified, false},
		{"/kakopomoci.v1.NopeService/Login", unspecified, false},
		{"/kakopomoci.v1.AuthService", unspecified, false},
		{"/kakopomoci.v1.AuthService/Login/extra", unspecified, false},
		{"", unspecified, false},
	}

	for _, tt := range tests {
		t.Run(tt.procedure, func(t *testing.T) {
			t.Parallel()

			got, ok := rpcmeta.RequiredRole(tt.procedure)
			if got != tt.want || ok != tt.wantOK {
				t.Errorf("RequiredRole(%q) = %v, %v; want %v, %v", tt.procedure, got, ok, tt.want, tt.wantOK)
			}
		})
	}
}
