package service

import (
	"context"

	kakopomociv1 "github.com/dusansimic/kako-pomoci/backend/gen/kakopomoci/v1"
	"github.com/dusansimic/kako-pomoci/backend/internal/version"
)

// MetaService implements kakopomoci.v1.MetaService.
type MetaService struct{}

// GetVersion returns the build version.
func (MetaService) GetVersion(context.Context, *kakopomociv1.GetVersionRequest) (*kakopomociv1.GetVersionResponse, error) {
	return &kakopomociv1.GetVersionResponse{Version: version.Version}, nil
}
