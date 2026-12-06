package main

import (
	"errors"
	"math"
	"math/bits"
	"time"
)

var (
	errTimeout    = errors.New("time limit exceeded")
	errLimit      = errors.New("state limit exceeded")
	errUnsolvable = errors.New("unsolvable")
)

// Metrics is the outcome of fully analysing one level.
type Metrics struct {
	Boxes      int    `json:"boxes"`
	Pushes     int    `json:"pushes"` // minimal number of pushes
	Moves      int    `json:"moves"`  // minimal number of moves
	W          int    `json:"w"`      // wall bounding-box width
	H          int    `json:"h"`      // wall bounding-box height
	PushStates int64  `json:"pushStates"`
	MoveStates int64  `json:"moveStates"`
	PushMillis int64  `json:"pushMillis"`
	MoveMillis int64  `json:"moveMillis"`
	Lurd       string `json:"lurd"`            // a move-optimal solution (lowercase = walk, uppercase = push)
	Error      string `json:"error,omitempty"` // why the level could not be solved (empty when solved)
}

// Solve computes the minimal push count, the minimal move count and one
// move-optimal solution.  Both searches are exact (admissible heuristics).
func (b *Board) Solve(deadline time.Time, limit int64) (*Metrics, error) {
	m := &Metrics{Boxes: b.n}
	m.W, m.H = b.Size()
	t0 := time.Now()
	p, pst, err := b.SolvePushes(deadline, limit)
	if err != nil {
		return nil, err
	}
	m.Pushes, m.PushStates, m.PushMillis = p, pst, time.Since(t0).Milliseconds()
	t1 := time.Now()
	mv, lurd, mst, err := b.SolveMoves(deadline, limit)
	if err != nil {
		return nil, err
	}
	if mv < p {
		return nil, errors.New("internal error: move-optimal solution has fewer moves than the push optimum")
	}
	m.Moves, m.MoveStates, m.MoveMillis, m.Lurd = mv, mst, time.Since(t1).Milliseconds(), lurd
	return m, nil
}

// ---------------------------------------------------------------------------
// Binary heap ordered by f (ties: deeper g first)
// ---------------------------------------------------------------------------
type openEntry struct{ f, g, idx int32 }

type openHeap []openEntry

func better(a, b openEntry) bool {
	if a.f != b.f {
		return a.f < b.f
	}
	return a.g > b.g
}

func (h *openHeap) push(e openEntry) {
	*h = append(*h, e)
	a := *h
	i := len(a) - 1
	for i > 0 {
		p := (i - 1) / 2
		if !better(e, a[p]) {
			break
		}
		a[i] = a[p]
		i = p
	}
	a[i] = e
}

func (h *openHeap) pop() openEntry {
	a := *h
	top := a[0]
	n := len(a) - 1
	last := a[n]
	if n > 0 {
		a = a[:n]
		i := 0
		for {
			l := 2*i + 1
			if l >= n {
				break
			}
			c := l
			if r := l + 1; r < n && better(a[r], a[l]) {
				c = r
			}
			if !better(a[c], last) {
				break
			}
			a[i] = a[c]
			i = c
		}
		a[i] = last
	}
	*h = a
	return top
}

// ---------------------------------------------------------------------------
// Shared helpers
// ---------------------------------------------------------------------------

// encodeKey builds the state key: sorted box cells (uint16 LE) + extra cell.
func encodeKey(buf []byte, boxes []int, extra int) (string, []byte) {
	buf = buf[:0]
	for _, c := range boxes {
		buf = append(buf, byte(c), byte(c>>8))
	}
	buf = append(buf, byte(extra), byte(extra>>8))
	return string(buf), buf
}

func decodeBoxes(key string, n int, boxes []int) []int {
	boxes = boxes[:0]
	for i := 0; i < n; i++ {
		boxes = append(boxes, int(key[2*i])|int(key[2*i+1])<<8)
	}
	return boxes
}

// replace returns (in dst) a new sorted list with cell `from` swapped for `to`.
func replace(dst, boxes []int, from, to int) []int {
	dst = dst[:0]
	inserted := false
	for _, c := range boxes {
		if c == from {
			continue
		}
		if !inserted && to < c {
			dst = append(dst, to)
			inserted = true
		}
		dst = append(dst, c)
	}
	if !inserted {
		dst = append(dst, to)
	}
	return dst
}

// checkLimit enforces the wall-clock deadline and the state budget (sampled
// so the check itself is negligible).
func checkLimit(expanded int64, deadline time.Time, limit int64, states int) error {
	if expanded&1023 != 0 {
		return nil
	}
	if !deadline.IsZero() && time.Now().After(deadline) {
		return errTimeout
	}
	if int64(states) > limit {
		return errLimit
	}
	return nil
}

func letterFor(b *Board, d int) (walk, push byte) {
	switch d {
	case -b.W:
		return 'u', 'U'
	case b.W:
		return 'd', 'D'
	case -1:
		return 'l', 'L'
	default:
		return 'r', 'R'
	}
}

// ---------------------------------------------------------------------------
// Push-optimal A*:  state = (boxes, normalised player region)
// ---------------------------------------------------------------------------
type pNode struct {
	key  string
	pmin int32 // smallest cell index of the player's reachable region
	g, h int32
}

type pushSearch struct {
	b                           *Board
	open, front, tmp, reg, reg2 []uint64
	boxBits, treated            []uint64
	buf                         []byte
	nodes                       []pNode
	best                        map[string]int32
	heap                        openHeap
	m                           *matcher
	boxes, list                 []int
	expanded                    int64
	deadline                    time.Time
	limit                       int64
}

// flood fills `reg` with everything reachable from start inside s.open and
// returns the smallest cell index of the region.
func (s *pushSearch) flood(start int, reg []uint64) int32 {
	clear(reg)
	clear(s.front)
	setBit(reg, start)
	setBit(s.front, start)
	for {
		s.b.dilate(s.tmp, s.front, s.open)
		changed := false
		for i := range s.tmp {
			nw := s.tmp[i] &^ reg[i]
			s.front[i] = nw
			reg[i] |= nw
			if nw != 0 {
				changed = true
			}
		}
		if !changed {
			break
		}
	}
	for i := 0; i < s.b.nwords; i++ {
		if reg[i] != 0 {
			return int32(i*64 + bits.TrailingZeros64(reg[i]))
		}
	}
	return -1
}

func (b *Board) SolvePushes(deadline time.Time, limit int64) (int, int64, error) {
	for _, bx := range b.boxes {
		if getBit(b.dead, bx) {
			return -1, 0, errUnsolvable
		}
	}
	if b.allOnGoals(b.boxes) {
		return 0, 0, nil
	}
	n := b.n
	s := &pushSearch{
		b: b, deadline: deadline, limit: limit,
		open: make([]uint64, b.nwords), front: make([]uint64, b.nwords), tmp: make([]uint64, b.nwords),
		reg: make([]uint64, b.nwords), reg2: make([]uint64, b.nwords),
		boxBits: make([]uint64, b.nwords), treated: make([]uint64, b.nwords),
		buf: make([]byte, 0, 2*n+2), best: make(map[string]int32), m: newMatcher(n),
		boxes: make([]int, 0, n), list: make([]int, 0, n),
	}
	h := b.matchingBound(s.m, b.boxes)
	if h >= matchINF {
		return -1, 0, errUnsolvable
	}
	boxBits := make([]uint64, b.nwords)
	for _, c := range b.boxes {
		setBit(boxBits, c)
	}
	for i := range s.open {
		s.open[i] = b.floor[i] &^ boxBits[i]
	}
	pmin := s.flood(b.player, s.reg)
	key, _ := encodeKey(s.buf, b.boxes, int(pmin))
	s.best[key] = 0
	s.nodes = append(s.nodes, pNode{key: key, pmin: pmin, g: 0, h: h})
	s.heap.push(openEntry{f: h, g: 0, idx: 0})

	for len(s.heap) > 0 {
		if err := checkLimit(s.expanded, deadline, limit, len(s.best)); err != nil {
			return -1, s.expanded, err
		}
		e := s.heap.pop()
		nd := s.nodes[e.idx]
		if g, ok := s.best[nd.key]; !ok || g < nd.g {
			continue // stale heap entry
		}
		if nd.h == 0 {
			return int(nd.g), s.expanded, nil
		}
		s.expanded++
		s.expand(nd)
	}
	return -1, s.expanded, errUnsolvable
}

func (s *pushSearch) expand(nd pNode) {
	b := s.b
	boxes := decodeBoxes(nd.key, b.n, s.boxes)
	clear(s.boxBits)
	for _, c := range boxes {
		setBit(s.boxBits, c)
	}
	for i := range s.open {
		s.open[i] = b.floor[i] &^ s.boxBits[i]
	}
	s.flood(int(nd.pmin), s.reg) // the player's region for this state
	ds := b.dirs()
	for _, bc := range boxes {
		for _, d := range ds {
			if !getBit(s.reg, bc-d) { // player cannot stand behind the box
				continue
			}
			dest := bc + d
			if b.wall[dest] || getBit(s.boxBits, dest) || getBit(b.dead, dest) {
				continue
			}
			clearBit(s.boxBits, bc)
			setBit(s.boxBits, dest)
			if !b.frozenDeadlock(s.boxBits, dest, s.treated) {
				// the player ends up on bc: open it, close dest, recompute the region
				s.open[bc>>6] |= 1 << (uint(bc) & 63)
				s.open[dest>>6] &^= 1 << (uint(dest) & 63)
				newBoxes := replace(s.list, boxes, bc, dest)
				pmin := s.flood(bc, s.reg2)
				s.open[bc>>6] &^= 1 << (uint(bc) & 63)
				s.open[dest>>6] |= 1 << (uint(dest) & 63)
				key, _ := encodeKey(s.buf, newBoxes, int(pmin))
				g2 := nd.g + 1
				if old, seen := s.best[key]; !seen || old > g2 {
					h2 := b.matchingBound(s.m, newBoxes)
					if h2 < matchINF {
						s.best[key] = g2
						s.nodes = append(s.nodes, pNode{key: key, pmin: pmin, g: g2, h: h2})
						s.heap.push(openEntry{f: g2 + h2, g: g2, idx: int32(len(s.nodes) - 1)})
					}
				}
			}
			clearBit(s.boxBits, dest)
			setBit(s.boxBits, bc)
		}
	}
}

// ---------------------------------------------------------------------------
// Move-optimal A*:  state = (boxes, exact player cell right after a push).
// Edges are "shortest walk to the next pushing square + one push", which is
// exact because an optimal solution never walks a non-shortest path between
// two consecutive pushes (boxes do not move while walking).
// ---------------------------------------------------------------------------
type mNode struct {
	key     string
	player  int32 // player cell (landing square after the push)
	g, h    int32
	parent  int32
	stand   int32 // square the player walked to before pushing
	boxFrom int32 // the box's square before the push
}

type moveSearch struct {
	b                     *Board
	open, visited, front  []uint64
	tmp, boxBits, treated []uint64
	dist, stamp           []int32
	curStamp              int32
	cells                 []int32
	nodes                 []mNode
	best                  map[string]int32
	heap                  openHeap
	m                     *matcher
	boxes, list           []int
	buf                   []byte
	expanded              int64
	deadline              time.Time
	limit                 int64
}

// heuristic = matching push bound + walk to the nearest square from which
// some box could ever be pushed.  Admissible and consistent.
func (s *moveSearch) heuristic(boxes []int, player int) int32 {
	mb := s.b.matchingBound(s.m, boxes)
	if mb >= matchINF || mb == 0 {
		return mb
	}
	best := int32(math.MaxInt32)
	ds := s.b.dirs()
	for _, bx := range boxes {
		for _, d := range ds {
			stand, dest := bx-d, bx+d
			if s.b.wall[stand] || s.b.wall[dest] || getBit(s.b.dead, dest) {
				continue // this push is impossible forever
			}
			w := s.b.walk(player, stand)
			if w >= 0 && w < best {
				best = w
			}
		}
	}
	if best == math.MaxInt32 {
		return matchINF // nothing can ever be pushed again and we are not solved
	}
	return mb + best
}

func (b *Board) SolveMoves(deadline time.Time, limit int64) (int, string, int64, error) {
	for _, bx := range b.boxes {
		if getBit(b.dead, bx) {
			return -1, "", 0, errUnsolvable
		}
	}
	if b.allOnGoals(b.boxes) {
		return 0, "", 0, nil
	}
	n := b.n
	s := &moveSearch{
		b: b, deadline: deadline, limit: limit,
		open: make([]uint64, b.nwords), visited: make([]uint64, b.nwords), front: make([]uint64, b.nwords),
		tmp: make([]uint64, b.nwords), boxBits: make([]uint64, b.nwords), treated: make([]uint64, b.nwords),
		dist: make([]int32, b.W*b.H), stamp: make([]int32, b.W*b.H), cells: make([]int32, 0, b.nf),
		best: make(map[string]int32), m: newMatcher(n), boxes: make([]int, 0, n), list: make([]int, 0, n),
		buf: make([]byte, 0, 2*n+2),
	}
	h := s.heuristic(b.boxes, b.player)
	if h >= matchINF {
		return -1, "", 0, errUnsolvable
	}
	key, _ := encodeKey(s.buf, b.boxes, b.player)
	s.best[key] = 0
	s.nodes = append(s.nodes, mNode{key: key, player: int32(b.player), g: 0, h: h, parent: -1})
	s.heap.push(openEntry{f: h, g: 0, idx: 0})

	for len(s.heap) > 0 {
		if err := checkLimit(s.expanded, deadline, limit, len(s.best)); err != nil {
			return -1, "", s.expanded, err
		}
		e := s.heap.pop()
		nd := s.nodes[e.idx]
		if g, ok := s.best[nd.key]; !ok || g < nd.g {
			continue
		}
		if nd.h == 0 {
			return int(nd.g), s.reconstruct(e.idx), s.expanded, nil
		}
		s.expanded++
		s.expand(e.idx, nd)
	}
	return -1, "", s.expanded, errUnsolvable
}

func (s *moveSearch) expand(idx int32, nd mNode) {
	b := s.b
	boxes := decodeBoxes(nd.key, b.n, s.boxes)
	clear(s.boxBits)
	for _, c := range boxes {
		setBit(s.boxBits, c)
	}
	for i := range s.open {
		s.open[i] = b.floor[i] &^ s.boxBits[i]
	}
	// breadth-first flood from the player's square, recording walk distances
	clear(s.visited)
	start := int(nd.player)
	s.curStamp++
	st := s.curStamp
	s.stamp[start] = st
	s.dist[start] = 0
	setBit(s.visited, start)
	setBit(s.front, start)
	s.cells = s.cells[:0]
	s.cells = append(s.cells, int32(start))
	var depth int32
	for {
		b.dilate(s.tmp, s.front, s.open)
		empty := true
		for i := range s.tmp {
			nw := s.tmp[i] &^ s.visited[i]
			s.front[i] = nw
			s.visited[i] |= nw
			if nw != 0 {
				empty = false
			}
		}
		if empty {
			break
		}
		depth++
		for i := range s.front {
			w := s.front[i]
			for w != 0 {
				bit := bits.TrailingZeros64(w)
				w &= w - 1
				c := i*64 + bit
				s.dist[c] = depth
				s.stamp[c] = st
				s.cells = append(s.cells, int32(c))
			}
		}
	}

	ds := b.dirs()
	for _, yc := range s.cells {
		y := int(yc)
		walk := s.dist[y]
		for _, d := range ds {
			u := y + d // is there a box to push?
			if !getBit(s.boxBits, u) {
				continue
			}
			dest := u + d
			if b.wall[dest] || getBit(s.boxBits, dest) || getBit(b.dead, dest) {
				continue
			}
			clearBit(s.boxBits, u)
			setBit(s.boxBits, dest)
			if !b.frozenDeadlock(s.boxBits, dest, s.treated) {
				newBoxes := replace(s.list, boxes, u, dest)
				key, buf := encodeKey(s.buf, newBoxes, u)
				s.buf = buf
				g2 := nd.g + walk + 1
				if old, seen := s.best[key]; !seen || old > g2 {
					h2 := s.heuristic(newBoxes, u)
					if h2 < matchINF {
						s.best[key] = g2
						s.nodes = append(s.nodes, mNode{key: key, player: int32(u), g: g2, h: h2,
							parent: idx, stand: int32(y), boxFrom: int32(u)})
						s.heap.push(openEntry{f: g2 + h2, g: g2, idx: int32(len(s.nodes) - 1)})
					}
				}
			}
			clearBit(s.boxBits, dest)
			setBit(s.boxBits, u)
		}
	}
}

// walkPath returns a shortest walk from `from` to `to` avoiding s.boxBits.
func (s *moveSearch) walkPath(from, to int) []byte {
	if from == to {
		return nil
	}
	b := s.b
	s.curStamp++
	st := s.curStamp
	prev := make([]int32, b.W*b.H)
	queue := make([]int32, 0, b.nf)
	s.stamp[from] = st
	queue = append(queue, int32(from))
	ds := b.dirs()
	found := false
	for qh := 0; qh < len(queue) && !found; qh++ {
		cur := int(queue[qh])
		for _, d := range ds {
			nb := cur + d
			if s.stamp[nb] == st || b.wall[nb] || getBit(s.boxBits, nb) {
				continue
			}
			s.stamp[nb] = st
			prev[nb] = int32(cur)
			if nb == to {
				found = true
				break
			}
			queue = append(queue, int32(nb))
		}
	}
	if !found {
		panic("internal error: walk path not found")
	}
	var out []byte
	for c := to; c != from; c = int(prev[c]) {
		walk, _ := letterFor(b, c-int(prev[c]))
		out = append(out, walk)
	}
	for i, j := 0, len(out)-1; i < j; i, j = i+1, j-1 {
		out[i], out[j] = out[j], out[i]
	}
	return out
}

// reconstruct turns the parent chain into a full LURD move sequence.
func (s *moveSearch) reconstruct(idx int32) string {
	var chain []mNode
	for i := idx; i >= 0; i = s.nodes[i].parent {
		chain = append(chain, s.nodes[i])
	}
	var out []byte
	for k := len(chain) - 2; k >= 0; k-- {
		par, cur := chain[k+1], chain[k]
		boxes := decodeBoxes(par.key, s.b.n, s.boxes)
		clear(s.boxBits)
		for _, c := range boxes {
			setBit(s.boxBits, c)
		}
		out = append(out, s.walkPath(int(par.player), int(cur.stand))...)
		_, push := letterFor(s.b, int(cur.boxFrom)-int(cur.stand))
		out = append(out, push)
	}
	return string(out)
}

// replay is an independent simulator (plain grid, no bitboards) used to
// double-check every solution the searches produce.
func replay(rows []string, lurd string) (moves, pushes int, solved bool, err error) {
	H := len(rows)
	W := 0
	for _, r := range rows {
		if len(r) > W {
			W = len(r)
		}
	}
	at := func(r, c int) byte {
		if r < 0 || r >= H || c < 0 || c >= W || c >= len(rows[r]) {
			return ' '
		}
		return rows[r][c]
	}
	wall := make([]bool, W*H)
	goal := make([]bool, W*H)
	box := make([]bool, W*H)
	pr, pc := -1, -1
	for r := 0; r < H; r++ {
		for c := 0; c < W; c++ {
			switch at(r, c) {
			case '#':
				wall[r*W+c] = true
			case '.', '*', '+':
				goal[r*W+c] = true
			}
			if at(r, c) == '$' || at(r, c) == '*' {
				box[r*W+c] = true
			}
			if at(r, c) == '@' || at(r, c) == '+' {
				pr, pc = r, c
			}
		}
	}
	delta := map[byte][2]int{'u': {-1, 0}, 'd': {1, 0}, 'l': {0, -1}, 'r': {0, 1}}
	for i := 0; i < len(lurd); i++ {
		ch := lurd[i]
		dl, ok := delta[ch|0x20]
		if !ok {
			return 0, 0, false, errors.New("bad move letter")
		}
		tr, tc := pr+dl[0], pc+dl[1]
		if tr < 0 || tr >= H || tc < 0 || tc >= W || wall[tr*W+tc] {
			return 0, 0, false, errors.New("walked into a wall / off the map")
		}
		if box[tr*W+tc] {
			nr, nc := tr+dl[0], tc+dl[1]
			if nr < 0 || nr >= H || nc < 0 || nc >= W || wall[nr*W+nc] || box[nr*W+nc] {
				return 0, 0, false, errors.New("illegal push")
			}
			if ch >= 'a' {
				return 0, 0, false, errors.New("push encoded as a walk")
			}
			box[tr*W+tc] = false
			box[nr*W+nc] = true
			pushes++
		} else if ch < 'a' {
			return 0, 0, false, errors.New("walk encoded as a push")
		}
		pr, pc = tr, tc
		moves++
	}
	solved = true
	for i := range goal {
		if goal[i] && !box[i] {
			solved = false
		}
	}
	return moves, pushes, solved, nil
}
