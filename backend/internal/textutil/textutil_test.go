package textutil_test

import (
	"strings"
	"testing"

	"github.com/dusansimic/kako-pomoci/backend/internal/textutil"
)

func TestSlugify(t *testing.T) {
	t.Parallel()
	tests := []struct{ in, want string }{
		{"Poplave 2026", "poplave-2026"},
		{"Požar na Fruškoj gori", "pozar-na-fruskoj-gori"},
		{"Đurđevdan: čaj & šećer, žito", "djurdjevdan-caj-secer-zito"},
		{"ЂУРЂЕВДАН Љубав Њива Џем", "djurdjevdan-ljubav-njiva-dzem"},
		{"Земљотрес у Краљеву", "zemljotres-u-kraljevu"},
		{"  --Olujno   nevreme--  ", "olujno-nevreme"},
		{"Café Über", "cafe-uber"},
		{"!!!", ""},
		{"", ""},
	}
	for _, tt := range tests {
		if got := textutil.Slugify(tt.in); got != tt.want {
			t.Errorf("Slugify(%q) = %q, want %q", tt.in, got, tt.want)
		}
	}

	long := textutil.Slugify("ab " + strings.Repeat("x", 200))
	if len(long) > textutil.MaxSlugLen {
		t.Errorf("slug too long: %d", len(long))
	}
}

func TestNormalizeSearch(t *testing.T) {
	t.Parallel()
	tests := []struct{ in, want string }{
		{"вода", "voda"},
		{"  Пелене   за бебе ", "Pelene za bebe"},
		{"Џемпер", "Džemper"},
		{"Њушка љуљашка", "Njuška ljuljaška"},
		{"water", "water"},
		{"", ""},
	}
	for _, tt := range tests {
		if got := textutil.NormalizeSearch(tt.in); got != tt.want {
			t.Errorf("NormalizeSearch(%q) = %q, want %q", tt.in, got, tt.want)
		}
	}
}

func TestEscapeLike(t *testing.T) {
	t.Parallel()
	tests := []struct{ in, want string }{
		{"100%", `100\%`},
		{"a_b", `a\_b`},
		{`a\b`, `a\\b`},
		{`%_\`, `\%\_\\`},
		{"plain", "plain"},
	}
	for _, tt := range tests {
		if got := textutil.EscapeLike(tt.in); got != tt.want {
			t.Errorf("EscapeLike(%q) = %q, want %q", tt.in, got, tt.want)
		}
	}
	q, like := textutil.SearchTerms("  100% вода_ ")
	if q != "100% voda_" || like != `100\% voda\_` {
		t.Errorf("SearchTerms = %q, %q", q, like)
	}
}
