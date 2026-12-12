package service

import (
	connect "connectrpc.com/connect/v2"
	"github.com/shopspring/decimal"

	"github.com/dusansimic/kako-pomoci/backend/internal/db/sqlc"
)

// MovementQuantity returns the signed quantity to store for a movement.
//
//   - donation_in and transfer_in: q must be positive; stored as it is.
//   - distribution_out and transfer_out: q is the amount that leaves and must
//     be positive; it is stored as a negative number.
//   - adjustment: q is signed and must not be zero; stored as it is.
//
// The database has the same rule as a CHECK constraint.
func MovementQuantity(kind sqlc.MovementKind, q decimal.Decimal) (decimal.Decimal, error) {
	switch kind {
	case sqlc.MovementKindDonationIn, sqlc.MovementKindTransferIn:
		if !q.IsPositive() {
			return decimal.Zero, connect.NewError(connect.CodeInvalidArgument, "quantity of an incoming movement must be greater than zero")
		}
		return q, nil
	case sqlc.MovementKindDistributionOut, sqlc.MovementKindTransferOut:
		if !q.IsPositive() {
			return decimal.Zero, connect.NewError(connect.CodeInvalidArgument, "quantity of an outgoing movement must be greater than zero")
		}
		return q.Neg(), nil
	case sqlc.MovementKindAdjustment:
		if q.IsZero() {
			return decimal.Zero, connect.NewError(connect.CodeInvalidArgument, "quantity of an adjustment must not be zero")
		}
		return q, nil
	default:
		return decimal.Zero, connect.NewError(connect.CodeInvalidArgument, "movement kind is not valid")
	}
}
