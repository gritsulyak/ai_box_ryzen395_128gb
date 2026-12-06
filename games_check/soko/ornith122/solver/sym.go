package main

// Symmetry handling: canonical forms (for exact duplicates under the 8
// dihedral symmetries) and a similarity test that also catches levels in
// the same room and near-duplicates.

type grid struct {
	w, h int
	c    []byte // row-major, w*h, cropped to the wall bounding box, player removed
}

// crop returns the wall-bounding-box of a level with the player removed
// (so two levels that differ only by the start square are identical).
func crop(rows []string) (grid, bool) {
	minR, maxR, minC, maxC := len(rows), -1, 1<<30, -1
	for r, row := range rows {
		for c := 0; c < len(row); c++ {
			if row[c] == '#' {
				if r < minR {
					minR = r
				}
				if r > maxR {
					maxR = r
				}
				if c < minC {
					minC = c
				}
				if c > maxC {
					maxC = c
				}
			}
		}
	}
	if maxR < 0 {
		return grid{}, false
	}
	g := grid{w: maxC - minC + 1, h: maxR - minR + 1}
	g.c = make([]byte, g.w*g.h)
	for r := 0; r < g.h; r++ {
		row := rows[minR+r]
		for c := 0; c < g.w; c++ {
			ch := byte(' ')
			if minC+c < len(row) {
				ch = row[minC+c]
			}
			switch ch { // drop the player
			case '@':
				ch = ' '
			case '+':
				ch = '.'
			}
			g.c[r*g.w+c] = ch
		}
	}
	return g, true
}

func (g grid) rot() grid { // 90 degrees clockwise
	n := grid{w: g.h, h: g.w, c: make([]byte, len(g.c))}
	for r := 0; r < n.h; r++ {
		for c := 0; c < n.w; c++ {
			n.c[r*n.w+c] = g.c[(g.h-1-c)*g.w+r]
		}
	}
	return n
}

func (g grid) mirror() grid { // left-right flip
	n := grid{w: g.w, h: g.h, c: make([]byte, len(g.c))}
	for r := 0; r < g.h; r++ {
		for c := 0; c < g.w; c++ {
			n.c[r*g.w+c] = g.c[r*g.w+g.w-1-c]
		}
	}
	return n
}

// transform applies one of the 8 dihedral symmetries.
func (g grid) transform(t int) grid {
	for k := 0; k < t%4; k++ {
		g = g.rot()
	}
	if t >= 4 {
		g = g.mirror()
	}
	return g
}

func (g grid) String() string { return string(g.c) }

// canonical is the lexicographically smallest of the 8 symmetry images.
func canonical(rows []string) string {
	g, ok := crop(rows)
	if !ok {
		return ""
	}
	best := g.String()
	for t := 1; t < 8; t++ {
		if s := g.transform(t).String(); s < best {
			best = s
		}
	}
	return best
}

// hammingA counts differing cells; wallsOnly counts differing wall cells.
func hamming(a, b []byte, wallsOnly bool) int {
	d := 0
	for i := range a {
		if a[i] != b[i] && (!wallsOnly || a[i] == '#' || b[i] == '#') {
			d++
		}
	}
	return d
}

func nearThreshold(cells int) int {
	t := cells / 16
	if t < 6 {
		t = 6
	}
	return t
}

// similarity classifies two levels:
//
//	"duplicate"  identical up to rotation/mirror (player ignored)
//	"same-room"  identical walls, different box/goal layout
//	"near"       same shape, only a handful of differing cells
//	""           not similar
func similarity(a, b grid) (string, int) {
	bestFull, bestWalls := -1, -1
	for t := 0; t < 8; t++ {
		tb := b.transform(t)
		if tb.w != a.w || tb.h != a.h {
			continue
		}
		if d := hamming(a.c, tb.c, false); bestFull < 0 || d < bestFull {
			bestFull = d
		}
		if d := hamming(a.c, tb.c, true); bestWalls < 0 || d < bestWalls {
			bestWalls = d
		}
	}
	if bestFull < 0 {
		return "", -1
	}
	switch {
	case bestFull == 0:
		return "duplicate", 0
	case bestWalls == 0:
		return "same-room", bestFull
	case bestFull <= nearThreshold(len(a.c)):
		return "near", bestFull
	}
	return "", -1
}
