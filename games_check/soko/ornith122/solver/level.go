package main

import (
	"archive/zip"
	"bytes"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"os"
	"path/filepath"
	"sort"
	"strings"
	"time"
)

// Level is one playable puzzle.  Box/Pushes/Moves are the solver-verified
// par values (minimal pushes and minimal moves) and are stored next to the
// map so the game can show them and verify.py can re-check them.
type Level struct {
	ID     int      `json:"id,omitempty"`
	Name   string   `json:"name"`
	Map    []string `json:"map"`
	Author string   `json:"author,omitempty"`
	Source string   `json:"source,omitempty"` // collection the level comes from
	Title  string   `json:"title,omitempty"`  // original title inside that collection
	Boxes  int      `json:"boxes,omitempty"`
	Pushes int      `json:"pushes,omitempty"`
	Moves  int      `json:"moves,omitempty"`
}

type LevelFile struct {
	Name   string  `json:"name"`
	Levels []Level `json:"levels"`
}

// PoolEntry is a candidate level together with its full solver metrics.
type PoolEntry struct {
	Level
	M *Metrics `json:"metrics,omitempty"`
}

type PoolFile struct {
	Name   string      `json:"name"`
	Levels []PoolEntry `json:"levels"`
}

func loadJSON(path string, v any) error {
	data, err := os.ReadFile(path)
	if err != nil {
		return err
	}
	return json.Unmarshal(data, v)
}

func saveJSON(path string, v any) error {
	var buf bytes.Buffer
	enc := json.NewEncoder(&buf)
	enc.SetIndent("", "  ")
	if err := enc.Encode(v); err != nil {
		return err
	}
	// Write atomically so an interrupted checkpoint can never leave a
	// truncated pool behind.
	tmp := path + ".tmp"
	if err := os.WriteFile(tmp, buf.Bytes(), 0o644); err != nil {
		return err
	}
	return os.Rename(tmp, path)
}

// ---------------------------------------------------------------------------
// .sok parsing
// ---------------------------------------------------------------------------
type rawLevel struct {
	title string
	rows  []string
}

// parseSok splits a .sok text into levels: a level is a run of non-blank,
// non-comment lines containing at least one '#' line; any '#' free lines in
// front of the first '#' line are the level title.
func parseSok(text string) []rawLevel {
	text = strings.ReplaceAll(text, "\r\n", "\n")
	text = strings.ReplaceAll(text, "\r", "\n")
	var out []rawLevel
	var block []string
	flush := func() {
		if len(block) > 0 {
			if lvl, ok := buildRaw(block); ok {
				out = append(out, lvl)
			}
			block = nil
		}
	}
	for _, ln := range strings.Split(text, "\n") {
		ln = strings.TrimRight(ln, " \t")
		if strings.HasPrefix(strings.TrimSpace(ln), ";") {
			continue
		}
		if strings.TrimSpace(ln) == "" {
			flush()
			continue
		}
		block = append(block, ln)
	}
	flush()
	return out
}

// isMapRow reports whether a line is part of a Sokoban map.  Requiring only
// map characters matters because several .sok files have header lines that
// contain '#' (e.g. "Sasquatch IX #16 is an improved version..."), which must
// not be mistaken for map rows.
func isMapRow(s string) bool {
	if !strings.Contains(s, "#") {
		return false
	}
	for _, r := range s {
		switch r {
		case '#', ' ', '@', '$', '*', '.', '+':
		default:
			return false
		}
	}
	return true
}

func buildRaw(block []string) (rawLevel, bool) {
	first := -1
	for i, ln := range block {
		if isMapRow(ln) {
			first = i
			break
		}
	}
	if first < 0 {
		return rawLevel{}, false
	}
	title := ""
	if first > 0 {
		title = strings.TrimSpace(strings.Join(block[:first], " "))
	}
	var rows []string
	for _, ln := range block[first:] {
		if isMapRow(ln) {
			rows = append(rows, ln)
		}
	}
	return rawLevel{title: title, rows: rows}, true
}

// validRaw checks the basics that every playable level must satisfy.
func validRaw(rows []string) bool {
	if len(rows) == 0 {
		return false
	}
	players, boxes, goals := 0, 0, 0
	for _, row := range rows {
		for _, ch := range row {
			switch ch {
			case '@':
				players++
			case '+':
				players++
				goals++
			case '$':
				boxes++
			case '*':
				boxes++
				goals++
			case '.':
				goals++
			}
		}
	}
	return players == 1 && boxes > 0 && boxes == goals
}

// ---------------------------------------------------------------------------
// Source collections
// ---------------------------------------------------------------------------
type SetInfo struct {
	ID         string // id of the zip on sokobano.de
	Collection string
	Author     string
	Note       string
}

// Skinner's sets: "These sets may be freely distributed provided they
// remain properly credited."  (http://users.bentonrea.com/~sasquatch/sokoban/)
var SKINNER = []SetInfo{
	{"microban", "Microban", "David W. Skinner", "155 puzzles, revised April 2000"},
	{"microban2", "Microban II", "David W. Skinner", "135 puzzles, April 2002"},
	{"microban3", "Microban III", "David W. Skinner", "101 puzzles, December 2009"},
	{"microban4", "Microban IV", "David W. Skinner", "102 puzzles, August 2010"},
	{"sasquatch", "Sasquatch", "David W. Skinner", "50 puzzles, January 1999 (revised 2010)"},
	{"sasquatch2", "Sasquatch II", "David W. Skinner", "50 puzzles, August 1999"},
	{"sasquatch3", "Sasquatch III", "David W. Skinner", "50 puzzles, June 2000"},
	{"sasquatch4", "Sasquatch IV", "David W. Skinner", "50 puzzles, March 2001"},
	{"sasquatch5", "Sasquatch V", "David W. Skinner", "50 puzzles, December 2001"},
	{"sasquatch6", "Sasquatch VI", "David W. Skinner", "50 puzzles, October 2002"},
	{"sasquatch7", "Sasquatch VII", "David W. Skinner", "50 puzzles, June 2004"},
	{"sasquatch8", "Sasquatch VIII", "David W. Skinner", "50 puzzles, March 2008"},
	{"sasquatch9", "Sasquatch IX", "David W. Skinner", "50 puzzles, April 2009"},
	{"sasquatch10", "Sasquatch X", "David W. Skinner", "50 puzzles, July 2010"},
	{"sasquatch11", "Sasquatch XI", "David W. Skinner", "50 puzzles, September 2010"},
	{"sasquatch12", "Sasquatch XII", "David W. Skinner", "50 puzzles"},
}

const setBaseURL = "http://sokobano.de/sets/"

// fetch downloads every collection zip and stores the .sok file as
// <dir>/<Collection>.sok (cached: existing files are kept).
func fetch(dir string, force bool) error {
	if err := os.MkdirAll(dir, 0o755); err != nil {
		return err
	}
	client := &http.Client{Timeout: 3 * time.Minute}
	for _, s := range SKINNER {
		dst := filepath.Join(dir, s.Collection+".sok")
		if !force {
			if _, err := os.Stat(dst); err == nil {
				continue
			}
		}
		var data []byte
		var lastErr error
		for attempt := 0; attempt < 4; attempt++ {
			resp, err := client.Get(setBaseURL + s.ID + ".zip")
			if err != nil {
				lastErr = err
				time.Sleep(time.Duration(attempt+1) * time.Second)
				continue
			}
			data, err = io.ReadAll(resp.Body)
			resp.Body.Close()
			if err != nil {
				lastErr = err
				time.Sleep(time.Duration(attempt+1) * time.Second)
				continue
			}
			if resp.StatusCode != http.StatusOK {
				lastErr = fmt.Errorf("HTTP %d", resp.StatusCode)
				time.Sleep(time.Duration(attempt+1) * time.Second)
				continue
			}
			lastErr = nil
			break
		}
		if lastErr != nil {
			return fmt.Errorf("%s: %w", s.ID, lastErr)
		}
		zr, err := zip.NewReader(bytes.NewReader(data), int64(len(data)))
		if err != nil {
			return fmt.Errorf("%s: %w", s.ID, err)
		}
		var wrote bool
		for _, f := range zr.File {
			if !strings.EqualFold(filepath.Ext(f.Name), ".sok") {
				continue
			}
			rc, err := f.Open()
			if err != nil {
				return fmt.Errorf("%s: %w", s.ID, err)
			}
			body, err := io.ReadAll(rc)
			rc.Close()
			if err != nil {
				return fmt.Errorf("%s: %w", s.ID, err)
			}
			if err := os.WriteFile(dst, body, 0o644); err != nil {
				return err
			}
			wrote = true
			break
		}
		if !wrote {
			return fmt.Errorf("%s: no .sok file inside the zip", s.ID)
		}
		fmt.Printf("  fetched %-14s -> %s\n", s.Collection, dst)
	}
	return nil
}

// importDir parses every .sok file in dir into a pool of candidate levels.
func importDir(dir string) (*PoolFile, error) {
	entries, err := os.ReadDir(dir)
	if err != nil {
		return nil, err
	}
	pool := &PoolFile{Name: "candidate pool"}
	byName := map[string]SetInfo{}
	for _, s := range SKINNER {
		byName[strings.ToLower(s.Collection)] = s
	}
	var names []string
	for _, e := range entries {
		if e.IsDir() || !strings.EqualFold(filepath.Ext(e.Name()), ".sok") {
			continue
		}
		names = append(names, e.Name())
	}
	sort.Strings(names)
	for _, name := range names {
		base := strings.TrimSuffix(filepath.Base(name), filepath.Ext(name))
		info, ok := byName[strings.ToLower(base)]
		if !ok {
			return nil, fmt.Errorf("%s: unknown collection (add it to the SETS table first)", name)
		}
		data, err := os.ReadFile(filepath.Join(dir, name))
		if err != nil {
			return nil, err
		}
		levels := parseSok(string(data))
		if len(levels) == 0 {
			return nil, fmt.Errorf("%s: no levels found", name)
		}
		kept, skipped := 0, 0
		for i, rl := range levels {
			if !validRaw(rl.rows) {
				skipped++
				continue
			}
			lvl := Level{
				Name:   fmt.Sprintf("%s %d", info.Collection, i+1),
				Map:    rl.rows,
				Author: info.Author,
				Source: info.Collection,
			}
			if t := rl.title; t != "" && t != fmt.Sprint(i+1) {
				lvl.Title = t
				lvl.Name = t
			}
			pool.Levels = append(pool.Levels, PoolEntry{Level: lvl})
			kept++
		}
		fmt.Printf("  %-14s %4d levels", info.Collection, kept)
		if skipped > 0 {
			fmt.Printf(" (%d non-level blocks skipped)", skipped)
		}
		fmt.Println()
	}
	return pool, nil
}
