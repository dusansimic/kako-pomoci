// Package textutil has the text helpers for slugs and search input.
package textutil

import (
	"strings"
	"unicode"

	"golang.org/x/text/unicode/norm"
)

// cyrillic maps the Serbian Cyrillic alphabet (lower case) to Latin.
var cyrillic = map[rune]string{
	'а': "a", 'б': "b", 'в': "v", 'г': "g", 'д': "d", 'ђ': "đ", 'е': "e",
	'ж': "ž", 'з': "z", 'и': "i", 'ј': "j", 'к': "k", 'л': "l", 'љ': "lj",
	'м': "m", 'н': "n", 'њ': "nj", 'о': "o", 'п': "p", 'р': "r", 'с': "s",
	'т': "t", 'ћ': "ć", 'у': "u", 'ф': "f", 'х': "h", 'ц': "c", 'ч': "č",
	'џ': "dž", 'ш': "š",
}

// CyrillicToLatin transliterates Serbian Cyrillic letters to Latin letters.
// Other characters stay as they are. Upper case letters give a capitalised
// Latin form ("Љ" gives "Lj").
func CyrillicToLatin(s string) string {
	var b strings.Builder
	b.Grow(len(s))
	for _, r := range s {
		lower := unicode.ToLower(r)
		lat, ok := cyrillic[lower]
		if !ok {
			b.WriteRune(r)
			continue
		}
		if lower != r { // upper case
			rs := []rune(lat)
			rs[0] = unicode.ToUpper(rs[0])
			lat = string(rs)
		}
		b.WriteString(lat)
	}
	return b.String()
}

// NormalizeSearch prepares user search input: Cyrillic becomes Latin, white
// space is trimmed and collapsed. Case and accents stay: the database folds
// them (f_unaccent(lower(...))).
func NormalizeSearch(s string) string {
	return strings.Join(strings.Fields(CyrillicToLatin(s)), " ")
}

var likeEscaper = strings.NewReplacer(`\`, `\\`, `%`, `\%`, `_`, `\_`)

// EscapeLike escapes the LIKE wildcards % and _ and the escape character \
// so that user text matches literally.
func EscapeLike(s string) string {
	return likeEscaper.Replace(s)
}

// SearchTerms returns the normalised search text and the same text escaped
// for LIKE. A blank input gives empty strings.
func SearchTerms(s string) (query, like string) {
	query = NormalizeSearch(s)
	return query, EscapeLike(query)
}

// MaxSlugLen is the longest slug that Slugify returns. It leaves room for a
// numeric suffix inside the 100 characters that the API allows.
const MaxSlugLen = 90

var slugFolder = strings.NewReplacer(
	"đ", "dj", "č", "c", "ć", "c", "š", "s", "ž", "z",
	"ß", "ss", "æ", "ae", "œ", "oe", "ł", "l", "ø", "o",
)

// Slugify makes a lower case ASCII slug with hyphens from a title. Cyrillic
// is transliterated, diacritics are removed (č ć to c, š to s, ž to z, đ to
// dj). The result can be empty when the title has no letters or digits.
func Slugify(title string) string {
	lat := slugFolder.Replace(strings.ToLower(CyrillicToLatin(title)))

	var b strings.Builder
	lastHyphen := true // no leading hyphen
	for _, r := range norm.NFD.String(lat) {
		switch {
		case r >= 'a' && r <= 'z', r >= '0' && r <= '9':
			b.WriteRune(r)
			lastHyphen = false
		case unicode.Is(unicode.Mn, r):
			// a combining mark of a letter: drop it
		default:
			if !lastHyphen {
				b.WriteByte('-')
				lastHyphen = true
			}
		}
	}
	out := strings.TrimRight(b.String(), "-")
	if len(out) > MaxSlugLen {
		out = strings.TrimRight(out[:MaxSlugLen], "-")
	}
	return out
}
