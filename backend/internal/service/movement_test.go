package service_test

import (
	"testing"

	connect "connectrpc.com/connect/v2"
	"github.com/shopspring/decimal"

	"github.com/dusansimic/kako-pomoci/backend/internal/db/sqlc"
	"github.com/dusansimic/kako-pomoci/backend/internal/service"
)

func TestMovementQuantity(t *testing.T) {
	t.Parallel()
	d := decimal.RequireFromString

	tests := []struct {
		name    string
		kind    sqlc.MovementKind
		in      string
		want    string
		wantErr bool
	}{
		{"donation in stays positive", sqlc.MovementKindDonationIn, "5.50", "5.5", false},
		{"transfer in stays positive", sqlc.MovementKindTransferIn, "2", "2", false},
		{"distribution out becomes negative", sqlc.MovementKindDistributionOut, "3", "-3", false},
		{"transfer out becomes negative", sqlc.MovementKindTransferOut, "1.25", "-1.25", false},
		{"adjustment keeps positive sign", sqlc.MovementKindAdjustment, "4", "4", false},
		{"adjustment keeps negative sign", sqlc.MovementKindAdjustment, "-4", "-4", false},
		{"adjustment zero", sqlc.MovementKindAdjustment, "0", "", true},
		{"donation zero", sqlc.MovementKindDonationIn, "0", "", true},
		{"donation negative", sqlc.MovementKindDonationIn, "-1", "", true},
		{"distribution negative input", sqlc.MovementKindDistributionOut, "-1", "", true},
		{"unknown kind", sqlc.MovementKind("bogus"), "1", "", true},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			t.Parallel()
			got, err := service.MovementQuantity(tt.kind, d(tt.in))
			if tt.wantErr {
				if err == nil || connect.CodeOf(err) != connect.CodeInvalidArgument {
					t.Fatalf("err = %v, want InvalidArgument", err)
				}
				return
			}
			if err != nil {
				t.Fatal(err)
			}
			if !got.Equal(d(tt.want)) {
				t.Fatalf("got %s, want %s", got, tt.want)
			}
		})
	}
}
