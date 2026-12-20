// Package scores keeps the persistent high score table of YaY.
//
// Entries are grouped by difficulty and ruleset; each group keeps its best
// MaxEntries entries (sorted by score, older entries first on ties). Queries
// filter by difficulty, ruleset and mode ("all" matches everything) and
// return the best N.
//
// Everything lives in one JSON file that is replaced atomically on every
// change (temporary file, fsync, rename, fsync of the directory), so a crash
// or power loss leaves either the old or the new table, never a torn one.
package scores

import (
	"encoding/json"
	"errors"
	"fmt"
	"log/slog"
	"os"
	"path/filepath"
	"sort"
	"strings"
	"sync"
	"time"
	"unicode"
	"unicode/utf8"
)

// Limits and allowed values.
const (
	// All matches every value in a query filter.
	All = "all"
	// MaxLevel is the last campaign level.
	MaxLevel = 40
	// MaxRounds bounds the rounds of one game.
	MaxRounds = 100
	// FileName is the name of the table inside the data directory.
	FileName = "scores.json"
	// DefaultLimit is the default number of entries a query returns.
	DefaultLimit = 10
	// MaxLimit is the largest accepted query limit.
	MaxLimit = 100
	// fileVersion is the on-disk format version.
	fileVersion = 1
)

var (
	// Difficulties are the difficulty ids, easiest first.
	Difficulties = []string{"super-easy", "easy", "normal", "hard", "super-hard", "insane"}
	// Rulesets are the ruleset ids.
	Rulesets = []string{"yatzy", "yahtzee", "maxi", "forced", "triple", "generala"}
	// Modes are the game modes that submit scores (demo games never do).
	Modes = []string{"campaign", "quick"}
)

// Entry is one row of the high score table.
type Entry struct {
	Name       string `json:"name"`
	Score      int    `json:"score"`
	Difficulty string `json:"difficulty"`
	Ruleset    string `json:"ruleset"`
	Mode       string `json:"mode"`
	Level      int    `json:"level"`
	Rounds     int    `json:"rounds"`
	Yatzies    int    `json:"yatzies"`
	Date       string `json:"date"` // RFC 3339, UTC
}

// ErrInvalid wraps every validation error.
var ErrInvalid = errors.New("invalid score")

// Options configure a Store.
type Options struct {
	// MaxNameLength is the longest name in characters (default 16).
	MaxNameLength int
	// MaxEntries is the number of entries kept per difficulty and ruleset
	// (default 200).
	MaxEntries int
	// Caps is the maximum score per ruleset; a ruleset without a cap is
	// rejected.
	Caps map[string]int
	Log  *slog.Logger
}

// Query selects entries; empty fields mean All.
type Query struct {
	Difficulty, Ruleset, Mode string
	Limit                     int
}

// fileFormat is the on-disk layout.
type fileFormat struct {
	Version int     `json:"version"`
	Entries []Entry `json:"entries"`
}

// Store is a concurrency-safe high score table backed by a file.
type Store struct {
	mu      sync.Mutex
	path    string
	opts    Options
	entries []Entry // sorted: best first
	now     func() time.Time
	log     *slog.Logger
}

// Open loads (or creates) the table in dir. A corrupt file is moved aside
// (scores.json.corrupt-<unix time>) and an empty table is started.
func Open(dir string, opts Options) (*Store, error) {
	if opts.Log == nil {
		opts.Log = slog.Default()
	}
	if opts.MaxNameLength < 1 {
		opts.MaxNameLength = 16
	}
	if opts.MaxEntries < 1 {
		opts.MaxEntries = 200
	}
	s := &Store{path: filepath.Join(dir, FileName), opts: opts, now: time.Now, log: opts.Log}
	b, err := os.ReadFile(s.path)
	switch {
	case errors.Is(err, os.ErrNotExist):
		return s, nil
	case err != nil:
		return nil, fmt.Errorf("reading %s: %w", s.path, err)
	}
	var f fileFormat
	if err := json.Unmarshal(b, &f); err != nil {
		aside := fmt.Sprintf("%s.corrupt-%d", s.path, time.Now().Unix())
		s.log.Error("high score table is corrupt; starting a new one", "file", s.path, "moved_to", aside, "err", err)
		if err := os.Rename(s.path, aside); err != nil {
			return nil, fmt.Errorf("moving corrupt %s aside: %w", s.path, err)
		}
		return s, nil
	}
	// Re-validate what was loaded, so a hand-edited file cannot inject
	// anything the API would refuse.
	for _, e := range f.Entries {
		if err := s.normalize(&e); err != nil {
			s.log.Warn("dropping invalid stored score", "err", err)
			continue
		}
		if _, err := time.Parse(time.RFC3339, e.Date); err != nil {
			s.log.Warn("dropping stored score with invalid date", "date", e.Date)
			continue
		}
		s.entries = append(s.entries, e)
	}
	s.entries = s.trim(sortEntries(s.entries))
	return s, nil
}

// Path returns the file backing the store.
func (s *Store) Path() string { return s.path }

// Len returns the number of stored entries.
func (s *Store) Len() int {
	s.mu.Lock()
	defer s.mu.Unlock()
	return len(s.entries)
}

// CheckQuery validates and normalises q (empty filters become All, a zero
// limit becomes DefaultLimit).
func CheckQuery(q *Query) error {
	if q.Difficulty == "" {
		q.Difficulty = All
	}
	if q.Ruleset == "" {
		q.Ruleset = All
	}
	if q.Mode == "" {
		q.Mode = All
	}
	if q.Limit == 0 {
		q.Limit = DefaultLimit
	}
	switch {
	case q.Difficulty != All && !contains(Difficulties, q.Difficulty):
		return fmt.Errorf("%w: unknown difficulty %q", ErrInvalid, q.Difficulty)
	case q.Ruleset != All && !contains(Rulesets, q.Ruleset):
		return fmt.Errorf("%w: unknown ruleset %q", ErrInvalid, q.Ruleset)
	case q.Mode != All && !contains(Modes, q.Mode):
		return fmt.Errorf("%w: unknown mode %q", ErrInvalid, q.Mode)
	case q.Limit < 1 || q.Limit > MaxLimit:
		return fmt.Errorf("%w: limit %d outside 1..%d", ErrInvalid, q.Limit, MaxLimit)
	}
	return nil
}

func (q Query) match(e Entry) bool {
	return (q.Difficulty == All || q.Difficulty == e.Difficulty) &&
		(q.Ruleset == All || q.Ruleset == e.Ruleset) &&
		(q.Mode == All || q.Mode == e.Mode)
}

// List returns the best entries matching q, best first.
func (s *Store) List(q Query) ([]Entry, error) {
	if err := CheckQuery(&q); err != nil {
		return nil, err
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	out := []Entry{}
	for _, e := range s.entries {
		if q.match(e) {
			out = append(out, e)
			if len(out) == q.Limit {
				break
			}
		}
	}
	return out, nil
}

// Result is the outcome of Submit.
type Result struct {
	// Entry is the stored (sanitized) entry.
	Entry Entry
	// Rank is the 1-based position among entries of the same difficulty,
	// ruleset and mode; 0 when the entry was not kept (its group is full of
	// better scores). Rank <= 10 means it made that top-10 list.
	Rank int
	// RankAll is the position on the overall list (all difficulties,
	// rulesets and modes), 0 when not kept.
	RankAll int
}

// Submit validates e, stores it and persists the table. The returned error
// wraps ErrInvalid for rejected submissions.
func (s *Store) Submit(e Entry) (Result, error) {
	if err := s.normalize(&e); err != nil {
		return Result{}, err
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	e.Date = s.now().UTC().Format(time.RFC3339)

	next := make([]Entry, 0, len(s.entries)+1)
	next = append(next, s.entries...)
	next = s.trim(sortEntries(append(next, e)))
	res := Result{Entry: e}
	same := Query{Difficulty: e.Difficulty, Ruleset: e.Ruleset, Mode: e.Mode}
	n := 0
	for i := range next {
		if same.match(next[i]) {
			n++
		}
		if next[i] == e {
			res.Rank, res.RankAll = n, i+1
			break
		}
	}
	if res.Rank == 0 {
		return res, nil // not good enough to be kept: nothing changes
	}
	if err := s.save(next); err != nil {
		return Result{}, err
	}
	s.entries = next
	return res, nil
}

// normalize sanitizes the name and checks plausibility.
func (s *Store) normalize(e *Entry) error {
	e.Name = SanitizeName(e.Name)
	if utf8.RuneCountInString(e.Name) > s.opts.MaxNameLength {
		e.Name = strings.TrimSpace(string([]rune(e.Name)[:s.opts.MaxNameLength]))
	}
	limit, capped := s.opts.Caps[e.Ruleset]
	switch {
	case e.Name == "":
		return fmt.Errorf("%w: name must contain 1..%d printable characters", ErrInvalid, s.opts.MaxNameLength)
	case !contains(Difficulties, e.Difficulty):
		return fmt.Errorf("%w: unknown difficulty %q", ErrInvalid, e.Difficulty)
	case !contains(Rulesets, e.Ruleset) || !capped:
		return fmt.Errorf("%w: unknown ruleset %q", ErrInvalid, e.Ruleset)
	case !contains(Modes, e.Mode):
		return fmt.Errorf("%w: unknown mode %q (campaign or quick)", ErrInvalid, e.Mode)
	case e.Mode == "campaign" && (e.Level < 1 || e.Level > MaxLevel):
		return fmt.Errorf("%w: campaign level %d outside 1..%d", ErrInvalid, e.Level, MaxLevel)
	case e.Mode == "quick" && e.Level != 0:
		return fmt.Errorf("%w: quick games have level 0, got %d", ErrInvalid, e.Level)
	case e.Score < 0 || e.Score > limit:
		return fmt.Errorf("%w: score %d outside 0..%d for ruleset %s", ErrInvalid, e.Score, limit, e.Ruleset)
	case e.Rounds < 0 || e.Rounds > MaxRounds:
		return fmt.Errorf("%w: rounds %d outside 0..%d", ErrInvalid, e.Rounds, MaxRounds)
	case e.Yatzies < 0 || e.Yatzies > MaxRounds || (e.Rounds > 0 && e.Yatzies > e.Rounds):
		return fmt.Errorf("%w: yatzies %d is not plausible for %d rounds", ErrInvalid, e.Yatzies, e.Rounds)
	}
	return nil
}

// SanitizeName makes a display name safe: control and format characters
// (including bidi overrides), private-use and other non-printable characters
// and the markup characters < > & " ' ` are removed, whitespace runs become
// one space and the result is trimmed. The result may be empty.
func SanitizeName(name string) string {
	if !utf8.ValidString(name) {
		name = strings.ToValidUTF8(name, "")
	}
	var b strings.Builder
	space := false
	for _, r := range name {
		switch {
		case unicode.IsSpace(r):
			space = true
			continue
		case unicode.IsControl(r), unicode.Is(unicode.Cf, r), strings.ContainsRune("<>&\"'`", r),
			r == utf8.RuneError, unicode.Is(unicode.Co, r), !unicode.IsPrint(r):
			continue
		}
		if space && b.Len() > 0 {
			b.WriteByte(' ')
		}
		space = false
		b.WriteRune(r)
	}
	return b.String()
}

// sortEntries orders by score (desc), then date (older first), then name.
func sortEntries(list []Entry) []Entry {
	sort.SliceStable(list, func(i, j int) bool {
		a, b := list[i], list[j]
		if a.Score != b.Score {
			return a.Score > b.Score
		}
		if a.Date != b.Date {
			return a.Date < b.Date
		}
		return a.Name < b.Name
	})
	return list
}

// trim keeps the best MaxEntries per difficulty and ruleset of a sorted list.
func (s *Store) trim(list []Entry) []Entry {
	count := map[string]int{}
	out := list[:0]
	for _, e := range list {
		k := e.Difficulty + "/" + e.Ruleset
		if count[k] < s.opts.MaxEntries {
			count[k]++
			out = append(out, e)
		}
	}
	return out
}

// save writes entries atomically. Caller holds s.mu.
func (s *Store) save(entries []Entry) error {
	b, err := json.MarshalIndent(fileFormat{Version: fileVersion, Entries: entries}, "", " ")
	if err != nil {
		return err
	}
	dir := filepath.Dir(s.path)
	tmp, err := os.CreateTemp(dir, ".scores-*.tmp")
	if err != nil {
		return fmt.Errorf("saving scores: %w", err)
	}
	name := tmp.Name()
	ok := false
	defer func() {
		if !ok {
			_ = tmp.Close()
			_ = os.Remove(name)
		}
	}()
	if err := tmp.Chmod(0o600); err != nil {
		return fmt.Errorf("saving scores: %w", err)
	}
	if _, err := tmp.Write(append(b, '\n')); err != nil {
		return fmt.Errorf("saving scores: %w", err)
	}
	if err := tmp.Sync(); err != nil {
		return fmt.Errorf("saving scores: %w", err)
	}
	if err := tmp.Close(); err != nil {
		return fmt.Errorf("saving scores: %w", err)
	}
	if err := os.Rename(name, s.path); err != nil {
		return fmt.Errorf("saving scores: %w", err)
	}
	ok = true
	if d, err := os.Open(dir); err == nil {
		_ = d.Sync()
		_ = d.Close()
	}
	return nil
}

func contains(list []string, v string) bool {
	for _, s := range list {
		if s == v {
			return true
		}
	}
	return false
}
