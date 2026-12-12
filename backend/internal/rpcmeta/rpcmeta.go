// Package rpcmeta reads the kakopomoci.v1.required_role method option from the
// generated protobuf descriptors.
package rpcmeta

import (
	"strings"

	"google.golang.org/protobuf/proto"
	"google.golang.org/protobuf/reflect/protoreflect"
	"google.golang.org/protobuf/reflect/protoregistry"
	"google.golang.org/protobuf/types/descriptorpb"

	kakopomociv1 "github.com/dusansimic/kako-pomoci/backend/gen/kakopomoci/v1"
)

// RequiredRole returns the required role of a Connect procedure, for example
// "/kakopomoci.v1.AuthService/Login". The boolean is false when the procedure
// is unknown or the method has no required_role option. Callers must deny then.
func RequiredRole(procedure string) (kakopomociv1.RequiredRole, bool) {
	service, method, ok := splitProcedure(procedure)
	if !ok {
		return kakopomociv1.RequiredRole_REQUIRED_ROLE_UNSPECIFIED, false
	}

	desc, err := protoregistry.GlobalFiles.FindDescriptorByName(protoreflect.FullName(service))
	if err != nil {
		return kakopomociv1.RequiredRole_REQUIRED_ROLE_UNSPECIFIED, false
	}

	svc, ok := desc.(protoreflect.ServiceDescriptor)
	if !ok {
		return kakopomociv1.RequiredRole_REQUIRED_ROLE_UNSPECIFIED, false
	}

	md := svc.Methods().ByName(protoreflect.Name(method))
	if md == nil {
		return kakopomociv1.RequiredRole_REQUIRED_ROLE_UNSPECIFIED, false
	}

	return roleOf(md)
}

// roleOf reads the required_role option of a method descriptor.
func roleOf(md protoreflect.MethodDescriptor) (kakopomociv1.RequiredRole, bool) {
	opts, ok := md.Options().(*descriptorpb.MethodOptions)
	if !ok || opts == nil || !proto.HasExtension(opts, kakopomociv1.E_RequiredRole) {
		return kakopomociv1.RequiredRole_REQUIRED_ROLE_UNSPECIFIED, false
	}

	role, ok := proto.GetExtension(opts, kakopomociv1.E_RequiredRole).(kakopomociv1.RequiredRole)
	if !ok || role == kakopomociv1.RequiredRole_REQUIRED_ROLE_UNSPECIFIED {
		return kakopomociv1.RequiredRole_REQUIRED_ROLE_UNSPECIFIED, false
	}

	return role, true
}

func splitProcedure(procedure string) (service, method string, ok bool) {
	procedure = strings.TrimPrefix(procedure, "/")

	service, method, ok = strings.Cut(procedure, "/")
	if !ok || service == "" || method == "" || strings.Contains(method, "/") {
		return "", "", false
	}

	return service, method, true
}
