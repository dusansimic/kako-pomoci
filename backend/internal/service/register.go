package service

import (
	connect "connectrpc.com/connect/v2"

	"github.com/dusansimic/kako-pomoci/backend/gen/kakopomoci/v1/kakopomociv1connect"
)

// Register adds every service to server.
func Register(server *connect.Server, d Deps) {
	kakopomociv1connect.RegisterMetaServiceHandler(server, MetaService{})
	kakopomociv1connect.RegisterAuthServiceHandler(server, NewAuthService(d))
	kakopomociv1connect.RegisterAdminServiceHandler(server, NewAdminService(d))

	kakopomociv1connect.RegisterPublicServiceHandler(server, NewPublicService(d))
	kakopomociv1connect.RegisterEmergencyServiceHandler(server, NewEmergencyService(d))
	kakopomociv1connect.RegisterLocationServiceHandler(server, NewLocationService(d))
	kakopomociv1connect.RegisterSupplyServiceHandler(server, NewSupplyService(d))
	kakopomociv1connect.RegisterVolunteerServiceHandler(server, NewVolunteerService(d))
}
