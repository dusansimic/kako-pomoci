package service

import (
	connect "connectrpc.com/connect/v2"

	"github.com/dusansimic/kako-pomoci/backend/gen/kakopomoci/v1/kakopomociv1connect"
)

// Stubs for services that a later phase implements. The embedded generated
// types answer CodeUnimplemented, but the auth interceptor still runs first,
// so the role matrix covers every method already.
type (
	publicStub struct {
		kakopomociv1connect.UnimplementedPublicServiceHandler
	}
	emergencyStub struct {
		kakopomociv1connect.UnimplementedEmergencyServiceHandler
	}
	locationStub struct {
		kakopomociv1connect.UnimplementedLocationServiceHandler
	}
	supplyStub struct {
		kakopomociv1connect.UnimplementedSupplyServiceHandler
	}
	volunteerStub struct {
		kakopomociv1connect.UnimplementedVolunteerServiceHandler
	}
)

// Register adds every service to server.
func Register(server *connect.Server, d Deps) {
	kakopomociv1connect.RegisterMetaServiceHandler(server, MetaService{})
	kakopomociv1connect.RegisterAuthServiceHandler(server, NewAuthService(d))
	kakopomociv1connect.RegisterAdminServiceHandler(server, NewAdminService(d))

	// TODO(P5): replace the stubs with real implementations.
	kakopomociv1connect.RegisterPublicServiceHandler(server, publicStub{})
	kakopomociv1connect.RegisterEmergencyServiceHandler(server, emergencyStub{})
	kakopomociv1connect.RegisterLocationServiceHandler(server, locationStub{})
	kakopomociv1connect.RegisterSupplyServiceHandler(server, supplyStub{})
	kakopomociv1connect.RegisterVolunteerServiceHandler(server, volunteerStub{})
}
