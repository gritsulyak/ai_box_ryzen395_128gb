package main

import (
	"flag"
	"fmt"
	"sort"
)

// cmdShortlist reduces a push-surveyed pool to a small, solvable set: for
// every distinct minimal push count it keeps only the few most playable
// levels (smallest boards, then collection order).  The exact minimal move
// count is then computed only for those levels, which is what makes the full
// pipeline practical.
func cmdShortlist(args []string) error {
	fs := flag.NewFlagSet("shortlist", flag.ExitOnError)
	in := fs.String("in", "sources/pool.json", "pool JSON with push metrics")
	out := fs.String("out", "sources/shortlist.json", "reduced pool to write")
	perPush := fs.Int("per-push", 3, "keep at most this many levels per push count")
	minPush := fs.Int("min-push", 9, "only consider levels with at least this many pushes")
	maxPush := fs.Int("max-push", 0, "only consider levels with at most this many pushes (0 = no limit)")
	minBoxes := fs.Int("min-boxes", 2, "ignore levels with fewer boxes")
	maxBoxes := fs.Int("max-boxes", 40, "ignore levels with more boxes")
	maxW := fs.Int("max-w", 40, "ignore levels wider than this")
	maxH := fs.Int("max-h", 32, "ignore levels taller than this")
	fs.Parse(args)

	var pool PoolFile
	if err := loadJSON(*in, &pool); err != nil {
		return err
	}
	collOrder := map[string]int{}
	for i, s := range SKINNER {
		collOrder[s.Collection] = i
	}

	groups := map[int][]int{}
	var solved []int
	for i := range pool.Levels {
		e := &pool.Levels[i]
		if e.M == nil {
			continue
		}
		if e.M.Error == "" && e.M.Moves > 0 {
			solved = append(solved, i)
			continue
		}
		if e.M.Error != "" || e.M.Pushes <= 0 {
			continue
		}
		bx, w, h := mapStats(e.Map)
		if bx < *minBoxes || bx > *maxBoxes || w > *maxW || h > *maxH {
			continue
		}
		if e.M.Pushes < *minPush || (*maxPush > 0 && e.M.Pushes > *maxPush) {
			continue
		}
		groups[e.M.Pushes] = append(groups[e.M.Pushes], i)
	}

	prio := func(i int) int {
		e := &pool.Levels[i]
		bx, w, h := mapStats(e.Map)
		return bx*w*h*64 + collOrder[e.Source]
	}
	pushes := make([]int, 0, len(groups))
	for p := range groups {
		pushes = append(pushes, p)
	}
	sort.Ints(pushes)

	keep := map[int]bool{}
	for _, p := range pushes {
		idx := groups[p]
		sort.SliceStable(idx, func(a, b int) bool { return prio(idx[a]) < prio(idx[b]) })
		if len(idx) > *perPush {
			// Keep a spread: the smallest/easiest boards and the largest,
			// most complex ones.  The exact move count varies a lot within a
			// push count, and the chain needs that variety to stay strictly
			// increasing in both metrics.
			half := *perPush / 2
			tail := *perPush - half
			picked := map[int]bool{}
			for _, i := range idx[:half] {
				picked[i] = true
			}
			for _, i := range idx[len(idx)-tail:] {
				picked[i] = true
			}
			idx = idx[:0]
			for i := range picked {
				idx = append(idx, i)
			}
		}
		for _, i := range idx {
			keep[i] = true
		}
	}
	for _, i := range solved {
		keep[i] = true
	}

	res := PoolFile{Name: "shortlist"}
	for i := range pool.Levels {
		if keep[i] {
			res.Levels = append(res.Levels, pool.Levels[i])
		}
	}
	if err := saveJSON(*out, &res); err != nil {
		return err
	}

	fmt.Printf("%d distinct push counts (>= %d), %d already fully solved, %d levels kept -> %s\n",
		len(pushes), *minPush, len(solved), len(res.Levels), *out)
	if len(pushes) > 0 {
		fmt.Printf("push range: %d..%d\n", pushes[0], pushes[len(pushes)-1])
		// report gaps so a missing count is visible
		var gaps []string
		for p := pushes[0]; p <= pushes[len(pushes)-1]; p++ {
			if _, ok := groups[p]; !ok {
				gaps = append(gaps, fmt.Sprint(p))
			}
		}
		if len(gaps) > 0 {
			fmt.Printf("missing push counts in that range: %v\n", gaps)
		}
	}
	return nil
}
