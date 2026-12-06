package main

// Frozen-box (freeze) deadlock detection.
//
// A box is *frozen* when it can never move again: it is blocked along the
// x-axis AND along the y-axis, where "blocked along an axis" means one of
//   * a wall on either side,
//   * a simple-deadlock square on BOTH sides (pushing it either way is a
//     deadlock in itself), or
//   * a neighbouring box on either side that is itself frozen once the
//     current box is treated as a wall (the player can never stand on the
//     current box to push the neighbour away).
// A state containing a frozen box that is not on a goal can never be solved.
//
// The "treated as wall" assumption is only made one level at a time and is
// justified as soon as the box making the assumption is itself proven frozen,
// so we collect the boxes of *successful* sub-checks only; boxes merely
// touched by a failed sub-check are not reported as frozen.

const (
	axisX = 0
	axisY = 1
)

// frozenDeadlock reports whether the box just pushed onto `dest` freezes a
// cluster that contains at least one box off its goal.
func (b *Board) frozenDeadlock(boxBits []uint64, dest int, treated []uint64) bool {
	clear(treated)
	var frozen []int
	if !b.isFrozen(dest, boxBits, treated, &frozen) {
		return false
	}
	for _, c := range frozen {
		if !getBit(b.goals, c) {
			return true
		}
	}
	return false
}

func (b *Board) isFrozen(c int, boxBits, treated []uint64, frozen *[]int) bool {
	var sub []int
	if !b.blockedAxis(c, axisX, boxBits, treated, &sub) {
		return false
	}
	if !b.blockedAxis(c, axisY, boxBits, treated, &sub) {
		return false
	}
	*frozen = append(*frozen, c)
	*frozen = append(*frozen, sub...)
	return true
}

// blockedAxis checks whether the box at c can ever be pushed along the axis.
// Neighbouring boxes are examined recursively (with c treated as a wall).
func (b *Board) blockedAxis(c, axis int, boxBits, treated []uint64, sub *[]int) bool {
	var d int
	if axis == axisX {
		d = 1
	} else {
		d = b.W
	}
	a, z := c-d, c+d
	if b.wall[a] || b.wall[z] {
		return true
	}
	if getBit(b.dead, a) && getBit(b.dead, z) {
		return true
	}
	for _, nb := range [2]int{a, z} {
		if !getBit(boxBits, nb) || getBit(treated, nb) {
			continue
		}
		setBit(treated, c) // the player can never stand on c to push nb away
		var deeper []int
		ok := b.isFrozen(nb, boxBits, treated, &deeper)
		clearBit(treated, c)
		if ok {
			*sub = append(*sub, deeper...)
			return true
		}
	}
	return false
}
