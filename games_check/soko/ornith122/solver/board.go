package main

import (
	"fmt"
	"sort"
)

// ---------------------------------------------------------------------------
// Bitset helpers.  Cells are indexed row-major as r*W + c on a padded grid
// whose width is a multiple of 64 (one or more whole words per row), so the
// row-wise bit-parallel flood fill never has to deal with partial words.
// ---------------------------------------------------------------------------
const maxWords = 64 // 4096 bits: enough for any level up to ~64x60

func setBit(b []uint64, i int)      { b[i>>6] |= 1 << (uint(i) & 63) }
func clearBit(b []uint64, i int)    { b[i>>6] &^= 1 << (uint(i) & 63) }
func getBit(b []uint64, i int) bool { return b[i>>6]&(1<<(uint(i)&63)) != 0 }

// Board is a fully pre-processed level: geometry, deadlock squares and the
// distance tables the searches need.
type Board struct {
	Rows   []string // original map rows (as given)
	OW, OH int      // original width / height

	W, H   int // padded width (multiple of 64, includes a 1-cell wall border) / height
	rw     int // words per row = W/64
	nwords int

	floor     []uint64 // squares the player can ever stand on (reachable, ignoring boxes)
	wall      []bool   // walls *and* unreachable space outside the playing area
	goals     []uint64
	goalCells []int
	dead      []uint64 // simple-deadlock squares (a box there can never reach a goal)

	player int
	boxes  []int // sorted
	n      int

	pushDist   []int32 // [cell*nGoals + gi]: pushes to move a box cell->goal gi (other boxes ignored), -1 = impossible
	walkDist   []int32 // [a*nf + b] over compact floor indices: player walk distance ignoring boxes, -1 = unreachable
	fidx       []int32 // cell -> compact floor index (-1 if not floor)
	floorCells []int
	nf         int
}

func (b *Board) dirs() [4]int { return [4]int{-b.W, b.W, -1, 1} }

// NewBoard parses a Sokoban map and pre-computes everything the solver needs.
func NewBoard(rows []string) (*Board, error) {
	H0 := len(rows)
	W0 := 0
	for _, r := range rows {
		if len(r) > W0 {
			W0 = len(r)
		}
	}
	if W0 == 0 || H0 == 0 {
		return nil, fmt.Errorf("empty map")
	}
	W := 64
	for W < W0+2 {
		W += 64
	}
	H := H0 + 2
	if (W*H+63)/64 > maxWords {
		return nil, fmt.Errorf("map too large (%dx%d)", W0, H0)
	}
	b := &Board{Rows: rows, OW: W0, OH: H0, W: W, H: H, rw: W / 64}
	b.nwords = (W*H + 63) / 64
	b.wall = make([]bool, W*H)
	for i := range b.wall {
		b.wall[i] = true
	}
	b.goals = make([]uint64, b.nwords)
	nPlayers := 0
	for r := 0; r < H0; r++ {
		for c := 0; c < len(rows[r]); c++ {
			ch := rows[r][c]
			cell := (r+1)*W + (c + 1)
			switch ch {
			case '#':
				b.wall[cell] = true
			case ' ', '.', '$', '*', '@', '+':
				b.wall[cell] = false
				switch ch {
				case '.', '+':
					setBit(b.goals, cell)
					b.goalCells = append(b.goalCells, cell)
				case '*':
					setBit(b.goals, cell)
					b.goalCells = append(b.goalCells, cell)
					b.boxes = append(b.boxes, cell)
				case '$':
					b.boxes = append(b.boxes, cell)
				}
				if ch == '@' || ch == '+' {
					b.player = cell
					nPlayers++
				}
			default:
				return nil, fmt.Errorf("bad character %q at %d,%d", ch, r, c)
			}
		}
	}
	if nPlayers != 1 {
		return nil, fmt.Errorf("need exactly one player, found %d", nPlayers)
	}
	if len(b.boxes) == 0 {
		return nil, fmt.Errorf("no boxes")
	}
	if len(b.boxes) != len(b.goalCells) {
		return nil, fmt.Errorf("%d boxes but %d goals", len(b.boxes), len(b.goalCells))
	}
	sort.Ints(b.boxes)
	b.n = len(b.boxes)

	// Floor = squares the player could reach if there were no boxes.  Every
	// other non-wall square (sealed rooms, space outside the walls) is
	// treated as wall so the searches can never wander into it.
	b.floor = make([]uint64, b.nwords)
	visited := make([]bool, W*H)
	stack := []int{b.player}
	visited[b.player] = true
	ds := b.dirs()
	for len(stack) > 0 {
		cur := stack[len(stack)-1]
		stack = stack[:len(stack)-1]
		setBit(b.floor, cur)
		b.floorCells = append(b.floorCells, cur)
		for _, d := range ds {
			nb := cur + d
			if !b.wall[nb] && !visited[nb] {
				visited[nb] = true
				stack = append(stack, nb)
			}
		}
	}
	for i := range b.wall {
		if !b.wall[i] && !visited[i] {
			b.wall[i] = true
		}
	}
	sort.Ints(b.floorCells)
	b.nf = len(b.floorCells)
	b.fidx = make([]int32, W*H)
	for i := range b.fidx {
		b.fidx[i] = -1
	}
	for i, c := range b.floorCells {
		b.fidx[c] = int32(i)
	}

	b.computeDead()
	b.computePushDist()
	b.computeWalkDist()
	return b, nil
}

// Width / Height of the wall bounding box (what the player sees).
func (b *Board) Size() (int, int) {
	minR, maxR, minC, maxC := b.H, -1, b.W, -1
	for i := 0; i < len(b.Rows); i++ {
		for c := 0; c < len(b.Rows[i]); c++ {
			if b.Rows[i][c] == '#' {
				if i < minR {
					minR = i
				}
				if i > maxR {
					maxR = i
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
		return b.OW, b.OH
	}
	return maxC - minC + 1, maxR - minR + 1
}

// computeDead marks simple deadlock squares: non-goal squares from which a
// box can never be pushed to any goal (reverse "pull" flood from the goals).
func (b *Board) computeDead() {
	live := make([]uint64, b.nwords)
	queue := make([]int, 0, len(b.goalCells))
	for _, g := range b.goalCells {
		setBit(live, g)
		queue = append(queue, g)
	}
	ds := b.dirs()
	for len(queue) > 0 {
		t := queue[0]
		queue = queue[1:]
		for _, d := range ds {
			s := t - d   // box would be pushed s -> t ...
			p := t - 2*d // ... by a player standing here
			if !b.wall[s] && !b.wall[p] && !getBit(live, s) {
				setBit(live, s)
				queue = append(queue, s)
			}
		}
	}
	b.dead = make([]uint64, b.nwords)
	for i := range b.dead {
		b.dead[i] = b.floor[i] &^ live[i]
	}
}

// computePushDist: for every goal, the number of pushes needed to bring a
// box from each square to that goal (other boxes ignored).
func (b *Board) computePushDist() {
	ng := len(b.goalCells)
	b.pushDist = make([]int32, b.W*b.H*ng)
	for i := range b.pushDist {
		b.pushDist[i] = -1
	}
	ds := b.dirs()
	for gi, g := range b.goalCells {
		dist := func(cell int) int32 { return b.pushDist[cell*ng+gi] }
		set := func(cell int, v int32) { b.pushDist[cell*ng+gi] = v }
		queue := []int{g}
		set(g, 0)
		for len(queue) > 0 {
			u := queue[0]
			queue = queue[1:]
			du := dist(u)
			for _, d := range ds {
				v := u - d   // box comes from v ...
				p := u - 2*d // ... player stands behind it at p
				if !b.wall[v] && !b.wall[p] && dist(v) < 0 {
					set(v, du+1)
					queue = append(queue, v)
				}
			}
		}
	}
}

// computeWalkDist: all-pairs player walking distances between floor squares
// (boxes ignored), stored over compact floor indices.
func (b *Board) computeWalkDist() {
	nf := b.nf
	b.walkDist = make([]int32, nf*nf)
	dist := make([]int32, nf)
	queue := make([]int32, nf)
	ds := b.dirs()
	for a := 0; a < nf; a++ {
		for i := range dist {
			dist[i] = -1
		}
		dist[a] = 0
		qh, qt := 0, 1
		queue[0] = int32(a)
		for qh < qt {
			cur := queue[qh]
			qh++
			curCell := b.floorCells[cur]
			for _, d := range ds {
				fi := b.fidx[curCell+d]
				if fi >= 0 && dist[fi] < 0 {
					dist[fi] = dist[cur] + 1
					queue[qt] = fi
					qt++
				}
			}
		}
		copy(b.walkDist[a*nf:(a+1)*nf], dist)
	}
}

// walk returns the box-free walking distance between two floor cells.
func (b *Board) walk(from, to int) int32 {
	return b.walkDist[int(b.fidx[from])*b.nf+int(b.fidx[to])]
}

// push returns the number of pushes to move a box from cell `from` to goal gi.
func (b *Board) push(from, gi int) int32 { return b.pushDist[from*len(b.goalCells)+gi] }

// dilate sets dst = (src grown by one square in the 4 directions) & open.
func (b *Board) dilate(dst, src, open []uint64) {
	rw := b.rw
	for i := 0; i < b.nwords; i++ {
		x := src[i]
		h := x<<1 | x>>1
		if i%rw != 0 {
			h |= src[i-1] >> 63 // bit 0 of this word: neighbour is bit 63 of the word on the left
		}
		if i%rw != rw-1 {
			h |= src[i+1] << 63 // bit 63: neighbour is bit 0 of the word on the right
		}
		dst[i] = h & open[i]
	}
	for i := 0; i < b.nwords; i++ {
		v := dst[i]
		if i >= rw {
			v |= src[i-rw]
		}
		if i+rw < b.nwords {
			v |= src[i+rw]
		}
		dst[i] = v & open[i]
	}
}

// allOnGoals reports whether every box in the sorted cell list sits on a goal.
func (b *Board) allOnGoals(boxes []int) bool {
	for _, c := range boxes {
		if !getBit(b.goals, c) {
			return false
		}
	}
	return true
}
