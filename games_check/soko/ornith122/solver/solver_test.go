package main

import (
	"testing"
	"time"
)

func mustSolve(t *testing.T, rows []string, pushes, moves int) *Metrics {
	t.Helper()
	b, err := NewBoard(rows)
	if err != nil {
		t.Fatalf("parse: %v", err)
	}
	m, err := b.Solve(time.Now().Add(2*time.Minute), 5_000_000)
	if err != nil {
		t.Fatalf("solve: %v", err)
	}
	if m.Pushes != pushes || m.Moves != moves {
		t.Fatalf("pushes/moves = %d/%d, want %d/%d", m.Pushes, m.Moves, pushes, moves)
	}
	mv, ps, ok, err := replay(rows, m.Lurd)
	if err != nil || !ok || mv != m.Moves || ps < m.Pushes {
		t.Fatalf("replay failed: %d/%d solved=%v err=%v", mv, ps, ok, err)
	}
	return m
}

func TestTrivial(t *testing.T) {
	mustSolve(t, []string{"#####", "#@$.#", "#####"}, 1, 1)
}

func TestCorner(t *testing.T) {
	mustSolve(t, []string{
		"######",
		"#.   #",
		"#    #",
		"#  $ #",
		"#  @ #",
		"#    #",
		"######",
	}, 4, 6)
}

func TestFourCorners(t *testing.T) {
	mustSolve(t, []string{
		"########",
		"# .  . #",
		"#      #",
		"# $  $ #",
		"#  @   #",
		"# $  $ #",
		"#      #",
		"# .  . #",
		"########",
	}, 8, 18)
}

func TestUnsolvable(t *testing.T) {
	// box already in a corner that is not a goal
	b, err := NewBoard([]string{"#####", "#$ .#", "# @ #", "#####"})
	if err != nil {
		t.Fatal(err)
	}
	if _, _, err := b.SolvePushes(time.Now().Add(time.Minute), 1_000_000); err != errUnsolvable {
		t.Fatalf("expected unsolvable, got %v", err)
	}
}

func TestFrozenDeadlock(t *testing.T) {
	// Two boxes against a wall: pushing the upper one into the wall column
	// freezes it off-goal.  The solver must still find the (legal) solution.
	rows := []string{
		"#######",
		"#.$ $.#",
		"#     #",
		"#  @  #",
		"#######",
	}
	mustSolve(t, rows, 2, 5)
}

func TestSymmetry(t *testing.T) {
	a := canonical([]string{"#####", "#@$.#", "#####"})
	b := canonical([]string{"#####", "#.$@#", "#####"}) // mirrored, player moved
	if a != b {
		t.Fatalf("mirror/player images should share a canonical form:\n%q\n%q", a, b)
	}
	if kind, _ := similarity(mustCrop(t, []string{"#####", "#@$.#", "#####"}), mustCrop(t, []string{"#####", "#.$@#", "#####"})); kind != "duplicate" {
		t.Fatalf("expected duplicate, got %q", kind)
	}
	// same room, different box/goal layout
	g1 := mustCrop(t, []string{"#######", "#.$ . #", "#     #", "#  @  #", "#######"})
	g2 := mustCrop(t, []string{"#######", "# .$  #", "#     #", "#  @  #", "#######"})
	if kind, _ := similarity(g1, g2); kind != "same-room" {
		t.Fatalf("expected same-room, got %q", kind)
	}
}

func mustCrop(t *testing.T, rows []string) grid {
	t.Helper()
	g, ok := crop(rows)
	if !ok {
		t.Fatal("crop failed")
	}
	return g
}

func TestSokParse(t *testing.T) {
	text := "header line\n\nSet: X\n\n1\n#####\n#@$.#\n#####\n\n2\n#####\n#.$@#\n#####\n"
	lv := parseSok(text)
	if len(lv) != 2 || lv[0].title != "1" || len(lv[0].rows) != 3 || lv[1].title != "2" {
		t.Fatalf("bad parse: %+v", lv)
	}
}
