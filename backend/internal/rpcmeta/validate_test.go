package rpcmeta_test

import (
	"errors"
	"testing"

	"buf.build/go/protovalidate"
	"google.golang.org/protobuf/proto"
	"google.golang.org/protobuf/reflect/protoreflect"
	"google.golang.org/protobuf/reflect/protoregistry"
	"google.golang.org/protobuf/types/dynamicpb"

	kakopomociv1 "github.com/dusansimic/kako-pomoci/backend/gen/kakopomoci/v1"
)

// TestValidationRulesCompile validates an empty value of every message. A rule
// that does not compile (bad CEL, bad pattern) makes protovalidate return a
// CompilationError instead of a ValidationError.
func TestValidationRulesCompile(t *testing.T) {
	t.Parallel()

	validator, err := protovalidate.New()
	if err != nil {
		t.Fatal(err)
	}

	protoregistry.GlobalFiles.RangeFilesByPackage("kakopomoci.v1", func(fd protoreflect.FileDescriptor) bool {
		for i := range fd.Messages().Len() {
			md := fd.Messages().Get(i)

			var compErr *protovalidate.CompilationError
			if err := validator.Validate(dynamicpb.NewMessage(md)); errors.As(err, &compErr) {
				t.Errorf("%s: %v", md.FullName(), err)
			}
		}

		return true
	})
}

func TestValidationRules(t *testing.T) {
	t.Parallel()

	validator, err := protovalidate.New()
	if err != nil {
		t.Fatal(err)
	}

	const id = "0190a3f0-7b1c-7000-8000-000000000001"

	str := proto.String

	tests := []struct {
		name    string
		msg     proto.Message
		wantErr bool
	}{
		{"slug ok", &kakopomociv1.GetEmergencyRequest{Slug: "poplave-2026"}, false},
		{"slug bad", &kakopomociv1.GetEmergencyRequest{Slug: "Poplave_2026"}, true},
		{"location bad uuid", &kakopomociv1.GetLocationRequest{EmergencyId: "x", Id: id}, true},
		{"lat out of range", &kakopomociv1.LatLng{Lat: 91, Lng: 0}, true},
		{"lng out of range", &kakopomociv1.LatLng{Lat: 0, Lng: 181}, true},
		{"page size zero", &kakopomociv1.ListUsersRequest{PageSize: 0}, true},
		{"page size ok", &kakopomociv1.ListUsersRequest{PageSize: 50}, false},
		{"page size too big", &kakopomociv1.ListUsersRequest{PageSize: 201}, true},
		{
			"request quantity ok",
			&kakopomociv1.CreateRequestRequest{
				EmergencyId: id, LocationId: id, ItemId: id,
				QuantityNeeded: str("12.5"), Priority: kakopomociv1.Priority_PRIORITY_HIGH,
			},
			false,
		},
		{
			"request quantity zero",
			&kakopomociv1.CreateRequestRequest{
				EmergencyId: id, LocationId: id, ItemId: id,
				QuantityNeeded: str("0.00"), Priority: kakopomociv1.Priority_PRIORITY_HIGH,
			},
			true,
		},
		{
			"request quantity three decimals",
			&kakopomociv1.CreateRequestRequest{
				EmergencyId: id, LocationId: id, ItemId: id,
				QuantityNeeded: str("1.234"), Priority: kakopomociv1.Priority_PRIORITY_HIGH,
			},
			true,
		},
		{
			"request any amount",
			&kakopomociv1.CreateRequestRequest{
				EmergencyId: id, LocationId: id, ItemId: id,
				Priority: kakopomociv1.Priority_PRIORITY_LOW,
			},
			false,
		},
		{
			"donation ok",
			&kakopomociv1.RecordMovementRequest{
				EmergencyId: id, LocationId: id, ItemId: id,
				Kind: kakopomociv1.MovementKind_MOVEMENT_KIND_DONATION_IN, Quantity: "10",
			},
			false,
		},
		{
			"donation negative",
			&kakopomociv1.RecordMovementRequest{
				EmergencyId: id, LocationId: id, ItemId: id,
				Kind: kakopomociv1.MovementKind_MOVEMENT_KIND_DONATION_IN, Quantity: "-10",
			},
			true,
		},
		{
			"adjustment negative ok",
			&kakopomociv1.RecordMovementRequest{
				EmergencyId: id, LocationId: id, ItemId: id,
				Kind: kakopomociv1.MovementKind_MOVEMENT_KIND_ADJUSTMENT, Quantity: "-3.5",
			},
			false,
		},
		{
			"movement kind transfer rejected",
			&kakopomociv1.RecordMovementRequest{
				EmergencyId: id, LocationId: id, ItemId: id,
				Kind: kakopomociv1.MovementKind_MOVEMENT_KIND_TRANSFER_IN, Quantity: "1",
			},
			true,
		},
		{
			"transfer same site",
			&kakopomociv1.TransferRequest{
				EmergencyId: id, FromLocationId: id, ToLocationId: id, ItemId: id, Quantity: "1",
			},
			true,
		},
		{
			"merge same item",
			&kakopomociv1.MergeItemsRequest{SourceItemId: id, TargetItemId: id},
			true,
		},
		{
			"radius without near",
			&kakopomociv1.ListLocationsRequest{EmergencyId: id, RadiusM: proto.Float64(100)},
			true,
		},
		{
			"radius with near",
			&kakopomociv1.ListLocationsRequest{
				EmergencyId: id, RadiusM: proto.Float64(100), Near: &kakopomociv1.LatLng{Lat: 44.8, Lng: 20.4},
			},
			false,
		},
		{
			"location bad email",
			&kakopomociv1.LocationInput{
				Name: "X", Kind: kakopomociv1.LocationKind_LOCATION_KIND_SHELTER,
				Position: &kakopomociv1.LatLng{}, Email: "nope",
			},
			true,
		},
		{
			"location ok",
			&kakopomociv1.LocationInput{
				Name: "X", Kind: kakopomociv1.LocationKind_LOCATION_KIND_SHELTER,
				Position: &kakopomociv1.LatLng{}, Email: "a@b.rs", Website: "https://b.rs",
			},
			false,
		},
		{
			"location kind unspecified",
			&kakopomociv1.LocationInput{Name: "X", Position: &kakopomociv1.LatLng{}},
			true,
		},
		{
			"enum undefined value",
			&kakopomociv1.EmergencyServiceSetStatusRequest{Id: id, Status: 99},
			true,
		},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			t.Parallel()

			err := validator.Validate(tt.msg)
			if (err != nil) != tt.wantErr {
				t.Errorf("Validate() error = %v, wantErr %v", err, tt.wantErr)
			}
		})
	}
}
