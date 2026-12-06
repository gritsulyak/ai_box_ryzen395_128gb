package main

import (
	"flag"
	"fmt"
	"os"
	"runtime"
	"strings"
	"sync"
	"time"
)

func usage() {
	fmt.Fprintf(os.Stderr, `sokosolver - parallel Sokoban solver and level-set builder

usage: sokosolver <command> [flags]

  fetch      download the source collections (.sok)      -dir sources/raw [-force]
  import     parse .sok files into a candidate pool      -dir sources/raw -out sources/pool.json
  solve      solve every level of a pool (parallel)      -in sources/pool.json
  shortlist  keep the best few levels per push count     -in sources/pool.json -out sources/shortlist.json
  select     build the strictly increasing level chain   -pool sources/pool.json -levels levels.json
  verify     re-solve and check a level file             -levels levels.json
  solutions  write LURD solutions for the e2e test       -levels levels.json -out _solutions.json
`)
}

func main() {
	if len(os.Args) < 2 {
		usage()
		os.Exit(2)
	}
	var err error
	switch os.Args[1] {
	case "fetch":
		err = cmdFetch(os.Args[2:])
	case "import":
		err = cmdImport(os.Args[2:])
	case "solve":
		err = cmdSolve(os.Args[2:])
	case "shortlist":
		err = cmdShortlist(os.Args[2:])
	case "select":
		err = cmdSelect(os.Args[2:])
	case "verify":
		err = cmdVerify(os.Args[2:])
	case "solutions":
		err = cmdSolutions(os.Args[2:])
	default:
		usage()
		os.Exit(2)
	}
	if err != nil {
		fmt.Fprintln(os.Stderr, "error:", err)
		os.Exit(1)
	}
}

func cmdFetch(args []string) error {
	fs := flag.NewFlagSet("fetch", flag.ExitOnError)
	dir := fs.String("dir", "sources/raw", "directory for the .sok files")
	force := fs.Bool("force", false, "re-download even if the file exists")
	fs.Parse(args)
	return fetch(*dir, *force)
}

func cmdImport(args []string) error {
	fs := flag.NewFlagSet("import", flag.ExitOnError)
	dir := fs.String("dir", "sources/raw", "directory with the .sok files")
	out := fs.String("out", "sources/pool.json", "pool JSON to write")
	fs.Parse(args)
	pool, err := importDir(*dir)
	if err != nil {
		return err
	}
	if err := saveJSON(*out, pool); err != nil {
		return err
	}
	fmt.Printf("imported %d candidate levels -> %s\n", len(pool.Levels), *out)
	return nil
}

// ---------------------------------------------------------------------------
// Parallel solving
// ---------------------------------------------------------------------------
type solveItem struct {
	name string
	rows []string
	m    *Metrics
	err  error
}

// solveLevel analyses one map and independently replays the solution.
// mode "push" only computes the minimal push count (fast; used to survey a
// pool), while "both" also finds the exact minimal move count.
func solveLevel(rows []string, mode string, timeout time.Duration, limit int64, keepLurd bool) (*Metrics, error) {
	b, err := NewBoard(rows)
	if err != nil {
		return nil, err
	}
	if mode == "push" {
		p, st, err := b.SolvePushes(time.Now().Add(timeout), limit)
		if err != nil {
			return nil, err
		}
		w, h := b.Size()
		return &Metrics{Boxes: b.n, Pushes: p, W: w, H: h, PushStates: st}, nil
	}
	m, err := b.Solve(time.Now().Add(timeout), limit)
	if err != nil {
		return nil, err
	}
	mv, ps, solved, err := replay(rows, m.Lurd)
	if err != nil || !solved || mv != m.Moves || ps < m.Pushes {
		return nil, fmt.Errorf("solution replay failed (moves %d/%d, pushes %d/%d, solved=%v, %v)",
			mv, m.Moves, ps, m.Pushes, solved, err)
	}
	if !keepLurd {
		m.Lurd = ""
	}
	return m, nil
}

// solveAll runs the items through a worker pool of the given size.  When
// onProgress is non-nil it is called (under the result mutex) every 25
// completed levels, which lets long runs checkpoint their results.
func solveAll(items []*solveItem, workers int, mode string, timeout time.Duration, limit int64, keepLurd bool, quiet bool, onProgress func()) {
	if workers < 1 {
		workers = 1
	}
	sem := make(chan struct{}, workers)
	var wg sync.WaitGroup
	var mu sync.Mutex
	done := 0
	for _, it := range items {
		wg.Add(1)
		sem <- struct{}{}
		go func(it *solveItem) {
			defer wg.Done()
			defer func() { <-sem }()
			t0 := time.Now()
			m, err := solveLevel(it.rows, mode, timeout, limit, keepLurd)
			mu.Lock()
			it.m, it.err = m, err
			done++
			if !quiet {
				if it.err != nil {
					fmt.Printf("  %4d/%d  %-22s FAILED: %v\n", done, len(items), it.name, it.err)
				} else {
					fmt.Printf("  %4d/%d  %-22s boxes=%2d pushes=%3d moves=%4d  %6.1fs\n",
						done, len(items), it.name, it.m.Boxes, it.m.Pushes, it.m.Moves, time.Since(t0).Seconds())
				}
			}
			if onProgress != nil && done%25 == 0 {
				onProgress()
			}
			mu.Unlock()
		}(it)
	}
	wg.Wait()
}

func mapStats(rows []string) (boxes, w, h int) {
	for _, r := range rows {
		boxes += strings.Count(r, "$") + strings.Count(r, "*")
		if len(r) > w {
			w = len(r)
		}
	}
	return boxes, w, len(rows)
}

// applyResults copies worker outcomes back into the pool (successful metrics
// or the failure reason) so partial runs can be resumed.
func applyResults(pool *PoolFile, items []*solveItem) {
	for i := range pool.Levels {
		if i >= len(items) || items[i] == nil {
			continue
		}
		if items[i].m != nil {
			pool.Levels[i].M = items[i].m
		} else if items[i].err != nil {
			pool.Levels[i].M = &Metrics{Error: items[i].err.Error()}
		}
	}
}

func cmdSolve(args []string) error {
	fs := flag.NewFlagSet("solve", flag.ExitOnError)
	in := fs.String("in", "sources/pool.json", "pool JSON (updated in place)")
	mode := fs.String("mode", "both", "what to compute: both (pushes+moves) or push (pushes only)")
	workers := fs.Int("workers", runtime.GOMAXPROCS(0), "parallel levels, stage 1")
	timeout := fs.Duration("timeout", 30*time.Second, "per-level time limit, stage 1")
	limit := fs.Int64("limit", 3_000_000, "per-level state limit, stage 1")
	bigWorkers := fs.Int("big-workers", 4, "parallel levels, stage 2 (levels that hit a stage-1 limit)")
	bigTimeout := fs.Duration("big-timeout", 15*time.Minute, "per-level time limit, stage 2")
	bigLimit := fs.Int64("big-limit", 200_000_000, "per-level state limit, stage 2")
	minBoxes := fs.Int("min-boxes", 1, "ignore levels with fewer boxes")
	maxBoxes := fs.Int("max-boxes", 40, "ignore levels with more boxes")
	maxW := fs.Int("max-w", 40, "ignore levels wider than this")
	maxH := fs.Int("max-h", 32, "ignore levels taller than this")
	quiet := fs.Bool("quiet", false, "only print the summary")
	resume := fs.Bool("resume", true, "skip levels that already have a successful result in the pool")
	fs.Parse(args)
	if *mode != "both" && *mode != "push" {
		return fmt.Errorf("invalid -mode %q (want both or push)", *mode)
	}

	var pool PoolFile
	if err := loadJSON(*in, &pool); err != nil {
		return err
	}
	items := make([]*solveItem, len(pool.Levels))
	var todo []*solveItem
	skipped := 0
	for i := range pool.Levels {
		e := &pool.Levels[i]
		bx, w, h := mapStats(e.Map)
		eligible := bx >= *minBoxes && bx <= *maxBoxes && w <= *maxW && h <= *maxH
		if !eligible {
			skipped++
			continue
		}
		if *resume && e.M != nil && e.M.Error == "" {
			done := e.M.Moves > 0
			if *mode == "push" {
				done = e.M.Pushes > 0
			}
			if done {
				items[i] = &solveItem{name: e.Name, rows: e.Map, m: e.M}
				continue
			}
		}
		items[i] = &solveItem{name: e.Name, rows: e.Map}
		todo = append(todo, items[i])
	}
	t0 := time.Now()
	if len(todo) == 0 {
		fmt.Printf("all eligible levels already solved (%d skipped by size/box filters)\n", skipped)
	} else {
		fmt.Printf("solving %d levels with %d workers in %q mode (stage 1: %s / %d states per level; %d skipped)\n",
			len(todo), *workers, *mode, *timeout, *limit, skipped)
	}
	save := func() {
		applyResults(&pool, items)
		if err := saveJSON(*in, &pool); err != nil {
			fmt.Fprintln(os.Stderr, "checkpoint:", err)
		}
	}
	solveAll(todo, *workers, *mode, *timeout, *limit, false, *quiet, save)
	save()

	var retry []*solveItem
	for _, it := range todo {
		if it.err == errLimit || it.err == errTimeout {
			retry = append(retry, it)
		}
	}
	if len(retry) > 0 {
		fmt.Printf("stage 2: %d levels exceeded the stage-1 budget, retrying with %d workers (%s / %d states)\n",
			len(retry), *bigWorkers, *bigTimeout, *bigLimit)
		solveAll(retry, *bigWorkers, *mode, *bigTimeout, *bigLimit, false, *quiet, save)
		save()
	}

	// summary per collection
	type agg struct{ total, solved, minP, maxP int }
	sums := map[string]*agg{}
	order := []string{}
	for i := range pool.Levels {
		e := &pool.Levels[i]
		if items[i] == nil {
			continue // filtered out
		}
		if e.M == nil {
			e.M = &Metrics{}
		}
		a := sums[e.Source]
		if a == nil {
			a = &agg{minP: 1 << 30}
			sums[e.Source] = a
			order = append(order, e.Source)
		}
		a.total++
		if items[i].err != nil || e.M.Error != "" {
			continue
		}
		a.solved++
		if e.M.Pushes < a.minP {
			a.minP = e.M.Pushes
		}
		if e.M.Pushes > a.maxP {
			a.maxP = e.M.Pushes
		}
	}
	fmt.Printf("\ndone in %.1fs\n", time.Since(t0).Seconds())
	fmt.Printf("%-16s %6s %6s  %s\n", "collection", "levels", "solved", "pushes")
	for _, s := range order {
		a := sums[s]
		fmt.Printf("%-16s %6d %6d  %d..%d\n", s, a.total, a.solved, a.minP, a.maxP)
	}
	failed := 0
	for _, it := range items {
		if it != nil && it.err != nil {
			failed++
		}
	}
	fmt.Printf("%-16s %6d %6d  (%d not solved within the limits)\n", "total", len(todo), len(todo)-failed, failed)
	return nil
}

func cmdSolutions(args []string) error {
	fs := flag.NewFlagSet("solutions", flag.ExitOnError)
	levels := fs.String("levels", "levels.json", "level file to solve")
	out := fs.String("out", "_solutions.json", "where to write the LURD solutions")
	workers := fs.Int("workers", runtime.GOMAXPROCS(0), "parallel levels")
	timeout := fs.Duration("timeout", 15*time.Minute, "per-level time limit")
	limit := fs.Int64("limit", 200_000_000, "per-level state limit")
	fs.Parse(args)
	var lf LevelFile
	if err := loadJSON(*levels, &lf); err != nil {
		return err
	}
	items := make([]*solveItem, len(lf.Levels))
	for i := range lf.Levels {
		items[i] = &solveItem{name: lf.Levels[i].Name, rows: lf.Levels[i].Map}
	}
	solveAll(items, *workers, "both", *timeout, *limit, true, true, nil)
	sols := make([]string, len(items))
	for i, it := range items {
		if it.err != nil {
			return fmt.Errorf("%s: %w", it.name, it.err)
		}
		sols[i] = it.m.Lurd
	}
	if err := saveJSON(*out, sols); err != nil {
		return err
	}
	fmt.Printf("wrote %d solutions -> %s\n", len(sols), *out)
	return nil
}

func cmdVerify(args []string) error {
	fs := flag.NewFlagSet("verify", flag.ExitOnError)
	levels := fs.String("levels", "levels.json", "level file to check")
	keep := fs.Int("keep", 10, "number of leading hand-made levels that are exempt from the monotonic rule")
	workers := fs.Int("workers", runtime.GOMAXPROCS(0), "parallel levels")
	timeout := fs.Duration("timeout", 15*time.Minute, "per-level time limit")
	limit := fs.Int64("limit", 200_000_000, "per-level state limit")
	fs.Parse(args)

	var lf LevelFile
	if err := loadJSON(*levels, &lf); err != nil {
		return err
	}
	fmt.Printf("=== Sokoban level verification (%s) ===\n\n", *levels)
	problems := 0
	for i := range lf.Levels {
		if lf.Levels[i].ID != i+1 {
			problems++
			fmt.Printf("  level %d has id %d (ids must be 1..N in order)\n", i+1, lf.Levels[i].ID)
		}
	}
	items := make([]*solveItem, len(lf.Levels))
	grids := make([]grid, len(lf.Levels))
	for i := range lf.Levels {
		l := &lf.Levels[i]
		items[i] = &solveItem{name: l.Name, rows: l.Map}
		if _, err := NewBoard(l.Map); err != nil {
			problems++
			fmt.Printf("  level %d %s: MALFORMED: %v\n", l.ID, l.Name, err)
			items[i].err = err
		}
		grids[i], _ = crop(l.Map)
	}
	solveAll(items, *workers, "both", *timeout, *limit, false, true, nil)

	fmt.Printf("%4s  %-24s %7s %4s %6s %6s  %s\n", "#", "name", "size", "box", "push", "move", "source")
	monoOK := true
	for i, it := range items {
		l := &lf.Levels[i]
		size := fmt.Sprintf("%dx%d", len(l.Map[0]), len(l.Map))
		if it.err != nil {
			problems++
			fmt.Printf("%4d  %-24s %7s %4d %6s %6s  %s\n", l.ID, trunc(l.Name, 24), size, l.Boxes, "-", "-", "UNSOLVED: "+it.err.Error())
			continue
		}
		if l.Boxes == 0 {
			l.Boxes, l.Pushes, l.Moves = it.m.Boxes, it.m.Pushes, it.m.Moves
		} else if l.Boxes != it.m.Boxes || l.Pushes != it.m.Pushes || l.Moves != it.m.Moves {
			problems++
			fmt.Printf("%4d  %-24s par mismatch: stored %d/%d, computed %d/%d\n", l.ID, trunc(l.Name, 24), l.Pushes, l.Moves, it.m.Pushes, it.m.Moves)
		}
		w, _ := it.m.W, it.m.H
		size = fmt.Sprintf("%dx%d", w, it.m.H)
		mark := ""
		if i >= *keep {
			prev := items[i-1]
			if prev.err != nil || !(it.m.Pushes > prev.m.Pushes && it.m.Moves > prev.m.Moves) {
				mark = "  <-- NOT increasing"
				monoOK = false
				problems++
			}
		}
		fmt.Printf("%4d  %-24s %7s %4d %6d %6d  %s%s\n", l.ID, trunc(l.Name, 24), size, it.m.Boxes, it.m.Pushes, it.m.Moves, l.Source, mark)
	}

	fmt.Println("\n=== Uniqueness / similarity (8 symmetries, player ignored) ===")
	pairs, tutorialPairs := 0, 0
	for i := 0; i < len(grids); i++ {
		for j := i + 1; j < len(grids); j++ {
			kind, d := similarity(grids[i], grids[j])
			if kind == "" {
				continue
			}
			if i < *keep && j < *keep {
				// the hand-made tutorial levels predate the strict rule
				tutorialPairs++
				continue
			}
			pairs++
			problems++
			fmt.Printf("  %s: level %d (%s) vs level %d (%s) diff=%d\n", kind, lf.Levels[i].ID, lf.Levels[i].Name, lf.Levels[j].ID, lf.Levels[j].Name, d)
		}
	}
	if pairs == 0 {
		fmt.Printf("  %d levels: no duplicates; no same-room or near-duplicate pairs involving a sourced level\n", len(grids))
	}
	if tutorialPairs > 0 {
		fmt.Printf("  note: %d similar pair(s) among the original tutorial levels 1..%d (kept as authored)\n", tutorialPairs, *keep)
	}
	if monoOK && len(lf.Levels) > *keep {
		fmt.Printf("\n=== Monotonic complexity: levels %d..%d strictly increase in BOTH pushes and moves ===\n", *keep+1, len(lf.Levels))
	}
	fmt.Printf("\n=== RESULT: %s ===\n", map[bool]string{true: "PASS", false: "FAIL"}[problems == 0])
	if problems > 0 {
		return fmt.Errorf("%d problem(s) found", problems)
	}
	return nil
}

func trunc(s string, n int) string {
	if len(s) <= n {
		return s
	}
	return s[:n-1] + "…"
}
