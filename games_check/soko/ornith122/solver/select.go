package main

import (
	"flag"
	"fmt"
	"runtime"
	"sort"
	"time"
)

// candidate is a pool level eligible for the chain, with its priority
// (smaller = nicer to play: small boards first, then collection order).
type candidate struct {
	idx  int // index into the pool
	g    grid
	prio int
}

// cmdSelect builds the level set: the hand-made levels are kept, then the
// longest chain of sourced levels in which BOTH the minimal pushes and the
// minimal moves strictly increase from one level to the next.  Levels that
// are similar to each other (or to a kept level) never appear together.
func cmdSelect(args []string) error {
	fs := flag.NewFlagSet("select", flag.ExitOnError)
	poolPath := fs.String("pool", "sources/pool.json", "solved candidate pool")
	levelsPath := fs.String("levels", "levels.json", "existing level file (its first -keep levels are preserved)")
	out := fs.String("out", "", "output level file (default: -levels)")
	keep := fs.Int("keep", 10, "leading hand-made levels to keep")
	minBoxes := fs.Int("min-boxes", 2, "minimum number of boxes (1-box levels are trivial)")
	maxW := fs.Int("max-w", 36, "maximum wall width")
	maxH := fs.Int("max-h", 22, "maximum wall height")
	target := fs.Int("target", 100, "minimum chain length")
	workers := fs.Int("workers", runtime.GOMAXPROCS(0), "parallel levels (for re-solving the kept levels)")
	fs.Parse(args)
	if *out == "" {
		*out = *levelsPath
	}

	var pool PoolFile
	if err := loadJSON(*poolPath, &pool); err != nil {
		return err
	}
	var lf LevelFile
	if err := loadJSON(*levelsPath, &lf); err != nil {
		return err
	}
	if len(lf.Levels) < *keep {
		return fmt.Errorf("%s has only %d levels, cannot keep %d", *levelsPath, len(lf.Levels), *keep)
	}
	result := LevelFile{Name: lf.Name}
	result.Levels = append(result.Levels, lf.Levels[:*keep]...)

	// par values of the kept levels (they define where the chain must start)
	items := make([]*solveItem, *keep)
	for i := range items {
		items[i] = &solveItem{name: result.Levels[i].Name, rows: result.Levels[i].Map}
	}
	solveAll(items, *workers, "both", time.Minute, 10_000_000, false, true, nil)
	for i, it := range items {
		if it.err != nil {
			return fmt.Errorf("kept level %d (%s): %w", i+1, it.name, it.err)
		}
		result.Levels[i].Boxes, result.Levels[i].Pushes, result.Levels[i].Moves = it.m.Boxes, it.m.Pushes, it.m.Moves
	}
	lastPush, lastMove := result.Levels[*keep-1].Pushes, result.Levels[*keep-1].Moves
	fmt.Printf("kept %d hand-made levels; the chain starts above %d pushes / %d moves\n", *keep, lastPush, lastMove)

	// candidates
	collOrder := map[string]int{}
	for i, s := range SKINNER {
		collOrder[s.Collection] = i
	}
	var keptGrids []grid
	for i := 0; i < *keep; i++ {
		if g, ok := crop(result.Levels[i].Map); ok {
			keptGrids = append(keptGrids, g)
		}
	}
	var cands []candidate
	for i := range pool.Levels {
		e := &pool.Levels[i]
		if e.M == nil || e.M.Error != "" {
			continue
		}
		if e.M.Boxes < *minBoxes || e.M.W > *maxW || e.M.H > *maxH {
			continue
		}
		if e.M.Pushes <= lastPush || e.M.Moves <= lastMove {
			continue
		}
		g, ok := crop(e.Map)
		if !ok {
			continue
		}
		similar := false
		for _, kg := range keptGrids {
			if kind, _ := similarity(kg, g); kind != "" {
				similar = true
				break
			}
		}
		if similar {
			continue
		}
		cands = append(cands, candidate{idx: i, g: g, prio: e.M.W*e.M.H*64 + collOrder[e.Source]})
	}
	fmt.Printf("%d candidate levels (boxes >= %d, pushes > %d, moves > %d, at most %dx%d)\n",
		len(cands), *minBoxes, lastPush, lastMove, *maxW, *maxH)

	// longest chain; drop the lower-priority member of any similar pair and retry
	blocked := map[int]bool{}
	var chain []int
	for {
		chain = longestChain(cands, &pool, blocked)
		drop := -1
	scan:
		for i := 0; i < len(chain); i++ {
			for j := i + 1; j < len(chain); j++ {
				if kind, _ := similarity(cands[chain[i]].g, cands[chain[j]].g); kind != "" {
					drop = chain[j]
					if cands[chain[i]].prio < cands[chain[j]].prio {
						drop = chain[i]
					}
					break scan
				}
			}
		}
		if drop < 0 {
			break
		}
		blocked[drop] = true
	}

	names := map[string]int{}
	for i := 0; i < *keep; i++ {
		names[result.Levels[i].Name]++
	}
	for _, ci := range chain {
		e := &pool.Levels[cands[ci].idx]
		l := e.Level
		l.ID = 0
		l.Boxes, l.Pushes, l.Moves = e.M.Boxes, e.M.Pushes, e.M.Moves
		if names[l.Name] > 0 { // keep names unique: prefix the collection
			l.Name = e.Source + " · " + l.Name
		}
		names[l.Name]++
		result.Levels = append(result.Levels, l)
	}
	for i := range result.Levels {
		result.Levels[i].ID = i + 1
	}
	if err := saveJSON(*out, &result); err != nil {
		return err
	}

	fmt.Printf("\nselected %d levels -> %s\n", len(chain), *out)
	if len(chain) > 0 {
		first, last := &result.Levels[*keep], &result.Levels[len(result.Levels)-1]
		fmt.Printf("pushes %d -> %d, moves %d -> %d\n", first.Pushes, last.Pushes, first.Moves, last.Moves)
	}
	if len(chain) < *target {
		return fmt.Errorf("chain of %d levels is shorter than the target of %d", len(chain), *target)
	}
	return nil
}

// longestChain returns (indices into cands forming) the longest sequence in
// which pushes and moves both strictly increase; ties are broken in favour
// of lower total priority.
func longestChain(cands []candidate, pool *PoolFile, blocked map[int]bool) []int {
	var idx []int
	for i := range cands {
		if !blocked[i] {
			idx = append(idx, i)
		}
	}
	met := func(i int) *Metrics { return pool.Levels[cands[i].idx].M }
	sort.Slice(idx, func(a, b int) bool {
		ma, mb := met(idx[a]), met(idx[b])
		if ma.Pushes != mb.Pushes {
			return ma.Pushes < mb.Pushes
		}
		return ma.Moves < mb.Moves
	})
	n := len(idx)
	best := make([]int, n)
	sum := make([]int64, n)
	from := make([]int, n)
	for i := range idx {
		best[i], sum[i], from[i] = 1, int64(cands[idx[i]].prio), -1
	}
	bi := 0
	for i := 0; i < n; i++ {
		mi := met(idx[i])
		for j := 0; j < i; j++ {
			mj := met(idx[j])
			if mj.Pushes >= mi.Pushes || mj.Moves >= mi.Moves {
				continue
			}
			if best[j]+1 > best[i] || (best[j]+1 == best[i] && sum[j]+int64(cands[idx[i]].prio) < sum[i]) {
				best[i] = best[j] + 1
				sum[i] = sum[j] + int64(cands[idx[i]].prio)
				from[i] = j
			}
		}
		if best[i] > best[bi] {
			bi = i
		}
	}
	var chain []int
	for k := bi; k >= 0; k = from[k] {
		chain = append(chain, idx[k])
	}
	for i, j := 0, len(chain)-1; i < j; i, j = i+1, j-1 {
		chain[i], chain[j] = chain[j], chain[i]
	}
	return chain
}
