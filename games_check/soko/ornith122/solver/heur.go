package main

// Admissible lower bound on the remaining pushes: a minimum-cost perfect
// matching between boxes and goals, using the "other boxes ignored" push
// distances.  It never overestimates (every box must reach some goal and
// the matching is the cheapest way to pair them up), and it changes by at
// most 1 per push, so A* may close a state the first time it is popped.

const matchINF = int32(1) << 20 // stands in for "unreachable" inside the cost matrix

// matcher is a reusable Hungarian (Kuhn-Munkres, O(n^3)) solver.
type matcher struct {
	n            int
	cost         []int32 // n*n, row-major
	u, v, p, way []int32 // potentials / matching, 1-indexed internally
	minv         []int32
	used         []bool
}

func newMatcher(n int) *matcher {
	m := &matcher{n: n}
	m.cost = make([]int32, n*n)
	m.u = make([]int32, n+1)
	m.v = make([]int32, n+1)
	m.p = make([]int32, n+1)
	m.way = make([]int32, n+1)
	m.minv = make([]int32, n+1)
	m.used = make([]bool, n+1)
	return m
}

// solve returns the minimum matching cost, or a value >= matchINF when no
// finite assignment exists (a box that cannot reach any unclaimed goal).
func (m *matcher) solve() int32 {
	n := m.n
	u, v, p, way, minv, used := m.u[:n+1], m.v[:n+1], m.p[:n+1], m.way[:n+1], m.minv[:n+1], m.used[:n+1]
	for i := range u {
		u[i], v[i], p[i], way[i] = 0, 0, 0, 0
	}
	for i := 1; i <= n; i++ {
		p[0] = int32(i)
		j0 := 0
		for j := range minv {
			minv[j] = matchINF
			used[j] = false
		}
		for {
			used[j0] = true
			i0 := p[j0]
			delta := matchINF
			j1 := 0
			row := m.cost[int(i0-1)*n : int(i0-1)*n+n]
			for j := 1; j <= n; j++ {
				if used[j] {
					continue
				}
				cur := row[j-1] - u[i0] - v[j]
				if cur < minv[j] {
					minv[j] = cur
					way[j] = int32(j0)
				}
				if minv[j] < delta {
					delta = minv[j]
					j1 = j
				}
			}
			for j := 0; j <= n; j++ {
				if used[j] {
					u[p[j]] += delta
					v[j] -= delta
				} else {
					minv[j] -= delta
				}
			}
			j0 = j1
			if p[j0] == 0 {
				break
			}
		}
		for {
			j1 := int(way[j0])
			p[j0] = p[j1]
			j0 = j1
			if j0 == 0 {
				break
			}
		}
	}
	var total int32
	for j := 1; j <= n; j++ {
		total += m.cost[int(p[j]-1)*n+int(j-1)]
		if total >= matchINF {
			return total
		}
	}
	return total
}

// matchingBound fills the cost matrix from the sorted box list and returns
// the minimum matching (matchINF or more when some box has no goal left).
func (b *Board) matchingBound(m *matcher, boxes []int) int32 {
	ng := len(b.goalCells)
	for i, bx := range boxes {
		base := bx * ng
		row := m.cost[i*ng : i*ng+ng]
		copy(row, b.pushDist[base:base+ng])
		for j := range row {
			if row[j] < 0 {
				row[j] = matchINF
			}
		}
	}
	return m.solve()
}
