package scores

import (
	"errors"
	"fmt"
	"io"
	"log/slog"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"testing"
	"time"
)

var caps = map[string]int{"yatzy": 374, "forced": 374, "yahtzee": 1575, "maxi": 649, "triple": 2244, "generala": 370}

func open(t *testing.T, dir string, maxEntries int) *Store {
	t.Helper()
	s, err := Open(dir, Options{MaxNameLength: 12, MaxEntries: maxEntries, Caps: caps,
		Log: slog.New(slog.NewTextHandler(io.Discard, nil))})
	if err != nil {
		t.Fatal(err)
	}
	return s
}

func entry(name string, score int) Entry {
	return Entry{Name: name, Score: score, Difficulty: "normal", Ruleset: "yatzy", Mode: "campaign", Level: 3, Rounds: 15}
}

func TestValidation(t *testing.T) {
	s := open(t, t.TempDir(), 200)
	bad := map[string]func(e *Entry){
		"difficulty":      func(e *Entry) { e.Difficulty = "medium" },
		"ruleset":         func(e *Entry) { e.Ruleset = "poker" },
		"mode":            func(e *Entry) { e.Mode = "demo" },
		"negative":        func(e *Entry) { e.Score = -1 },
		"above yatzy cap": func(e *Entry) { e.Score = 375 },
		"above generala":  func(e *Entry) { e.Ruleset, e.Score = "generala", 371 },
		"campaign lvl 0":  func(e *Entry) { e.Level = 0 },
		"campaign lvl 41": func(e *Entry) { e.Level = 41 },
		"quick level":     func(e *Entry) { e.Mode, e.Level = "quick", 1 },
		"rounds":          func(e *Entry) { e.Rounds = 101 },
		"yatzies":         func(e *Entry) { e.Yatzies = 16 },
		"neg yatzies":     func(e *Entry) { e.Yatzies = -1 },
		"empty name":      func(e *Entry) { e.Name = " \u202e\x00<>" },
	}
	for name, mod := range bad {
		e := entry("Ana", 100)
		mod(&e)
		if _, err := s.Submit(e); !errors.Is(err, ErrInvalid) {
			t.Errorf("%s: expected ErrInvalid, got %v", name, err)
		}
	}
	good := []func(e *Entry){
		func(e *Entry) { e.Ruleset, e.Score = "triple", 2244 },
		func(e *Entry) { e.Ruleset, e.Score = "maxi", 649 },
		func(e *Entry) { e.Ruleset, e.Score = "yahtzee", 1575 },
		func(e *Entry) { e.Mode, e.Level = "quick", 0 },
		func(e *Entry) { e.Level, e.Difficulty = 40, "insane" },
		func(e *Entry) { e.Score = 0 },
	}
	for i, mod := range good {
		e := entry("Ana", 100)
		mod(&e)
		if _, err := s.Submit(e); err != nil {
			t.Errorf("good %d: %v", i, err)
		}
	}
	if s.Len() != len(good) || len(bad) == 0 {
		t.Fatalf("len %d", s.Len())
	}
}

func TestSanitizeName(t *testing.T) {
	s := open(t, t.TempDir(), 200)
	cases := map[string]string{
		"  Åsa   Öberg ":                  "Åsa Öberg",
		"<b>x</b>":                        "bx/b",
		"a\u202eb\u200bc\x07d":            "abcd",
		"Very long name indeed, too long": "Very long na",
		"tab\tand\nnewline":               "tab and newl",
	}
	for in, want := range cases {
		res, err := s.Submit(Entry{Name: in, Score: 1, Difficulty: "easy", Ruleset: "maxi", Mode: "quick"})
		if err != nil {
			t.Fatalf("%q: %v", in, err)
		}
		if res.Entry.Name != want {
			t.Errorf("%q -> %q, want %q", in, res.Entry.Name, want)
		}
	}
}

func TestRankingFilteringAndPersistence(t *testing.T) {
	dir := t.TempDir()
	s := open(t, dir, 200)
	clock := time.Date(2026, 12, 1, 12, 0, 0, 0, time.UTC)
	s.now = func() time.Time { clock = clock.Add(time.Second); return clock }

	for i, sc := range []int{200, 300, 250, 300} {
		res, err := s.Submit(entry(fmt.Sprintf("P%d", i), sc))
		if err != nil {
			t.Fatal(err)
		}
		want := map[int]int{0: 1, 1: 1, 2: 2, 3: 2}[i] // equal score: the older entry stays ahead
		if res.Rank != want {
			t.Errorf("submission %d (%d): rank %d, want %d", i, sc, res.Rank, want)
		}
	}
	q := entry("Q", 340)
	q.Mode, q.Level, q.Difficulty = "quick", 0, "hard"
	if res, _ := s.Submit(q); res.Rank != 1 || res.RankAll != 1 {
		t.Errorf("quick: %+v", res)
	}
	m := entry("M", 600)
	m.Ruleset = "maxi"
	if _, err := s.Submit(m); err != nil {
		t.Fatal(err)
	}

	list, _ := s.List(Query{})
	names := []string{}
	for _, e := range list {
		names = append(names, e.Name)
	}
	if strings.Join(names, ",") != "M,Q,P1,P3,P2,P0" {
		t.Errorf("overall order %v", names)
	}
	for q, want := range map[Query]int{
		{Difficulty: "normal"}: 5, {Difficulty: "hard"}: 1, {Ruleset: "maxi"}: 1, {Mode: "quick"}: 1,
		{Mode: "campaign", Ruleset: "yatzy"}: 4, {Limit: 2}: 2, {Difficulty: "insane"}: 0,
	} {
		got, err := s.List(q)
		if err != nil || len(got) != want {
			t.Errorf("%+v: %d entries (%v), want %d", q, len(got), err, want)
		}
	}
	for _, q := range []Query{{Difficulty: "x"}, {Ruleset: "x"}, {Mode: "demo"}, {Limit: -1}, {Limit: MaxLimit + 1}} {
		if _, err := s.List(q); !errors.Is(err, ErrInvalid) {
			t.Errorf("%+v: %v", q, err)
		}
	}

	// reopen: same table
	s2 := open(t, dir, 200)
	list2, _ := s2.List(Query{})
	if len(list2) != len(list) || list2[0] != list[0] || list2[5] != list[5] {
		t.Fatalf("persistence: %v vs %v", list2, list)
	}
	if st, err := os.Stat(s2.Path()); err != nil || st.Mode().Perm() != 0o600 {
		t.Errorf("file mode: %v %v", st.Mode(), err)
	}
	if m, _ := filepath.Glob(filepath.Join(dir, ".scores-*")); len(m) != 0 {
		t.Errorf("temporary files left: %v", m)
	}
}

func TestCapacityPerGroup(t *testing.T) {
	dir := t.TempDir()
	s := open(t, dir, 10)
	for i := 0; i < 15; i++ {
		if _, err := s.Submit(entry("N", 100+i)); err != nil {
			t.Fatal(err)
		}
	}
	other := entry("E", 1)
	other.Difficulty = "easy"
	if _, err := s.Submit(other); err != nil {
		t.Fatal(err)
	}
	if s.Len() != 11 {
		t.Fatalf("normal/yatzy must keep 10, easy/yatzy 1: %d", s.Len())
	}
	res, err := s.Submit(entry("Low", 50))
	if err != nil || res.Rank != 0 {
		t.Fatalf("a score below a full group is not kept: %+v %v", res, err)
	}
	list, _ := s.List(Query{Difficulty: "normal", Limit: 100})
	if len(list) != 10 || list[9].Score != 105 || list[0].Score != 114 {
		t.Fatalf("kept the wrong ones: %v", list)
	}
}

func TestCorruptAndInvalidFile(t *testing.T) {
	dir := t.TempDir()
	path := filepath.Join(dir, FileName)
	_ = os.WriteFile(path, []byte("{not json"), 0o600)
	s := open(t, dir, 200)
	if s.Len() != 0 {
		t.Fatal("corrupt file must start empty")
	}
	if m, _ := filepath.Glob(path + ".corrupt-*"); len(m) != 1 {
		t.Fatal("corrupt file must be moved aside")
	}
	// hand-edited entries are re-validated
	_ = os.WriteFile(path, []byte(`{"version":1,"entries":[
		{"name":"Ok","score":100,"difficulty":"easy","ruleset":"yatzy","mode":"quick","level":0,"date":"2026-01-01T00:00:00Z"},
		{"name":"Cheat","score":99999,"difficulty":"easy","ruleset":"yatzy","mode":"quick","level":0,"date":"2026-01-01T00:00:00Z"},
		{"name":"NoDate","score":10,"difficulty":"easy","ruleset":"yatzy","mode":"quick","level":0,"date":"yesterday"}]}`), 0o600)
	s = open(t, dir, 200)
	if l, _ := s.List(Query{}); len(l) != 1 || l[0].Name != "Ok" {
		t.Fatalf("%v", l)
	}
}

func TestConcurrentSubmits(t *testing.T) {
	s := open(t, t.TempDir(), 200)
	var wg sync.WaitGroup
	for i := 0; i < 40; i++ {
		wg.Add(1)
		go func(i int) {
			defer wg.Done()
			if _, err := s.Submit(entry(fmt.Sprintf("G%d", i), i)); err != nil {
				t.Error(err)
			}
		}(i)
	}
	wg.Wait()
	if s.Len() != 40 {
		t.Fatal(s.Len())
	}
}
