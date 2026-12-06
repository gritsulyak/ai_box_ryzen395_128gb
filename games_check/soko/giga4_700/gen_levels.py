#!/usr/bin/env python3
"""Generate 100 new unique Sokoban levels for MicroSokoban."""

import random, json, sys

random.seed(42)

def pad_rows(rows, width):
    return [r.ljust(width, ' ') for r in rows]

def normalize(rows):
    """Trim empty borders."""
    if not rows:
        return ""
    min_x = None
    min_y = None
    max_x = 0
    max_y = 0
    for y, r in enumerate(rows):
        for x, c in enumerate(r):
            if c != ' ':
                min_x = x if min_x is None else min(min_x, x)
                max_x = max(max_x, x)
                min_y = y if min_y is None else min(min_y, y)
                max_y = max(max_y, y)
    if min_x is None:
        return ""
    out = []
    for y in range(min_y, max_y + 1):
        out.append(rows[y][min_x:max_x + 1])
    return "\n".join(out)

def reflect(rows):
    return [r[::-1] for r in rows]

def rotate(rows):
    h = len(rows)
    w = len(rows[0]) if rows else 0
    out = [[' ' for _ in range(h)] for _ in range(w)]
    for y in range(h):
        for x in range(w):
            out[x][h - 1 - y] = rows[y][x]
    return [''.join(r) for r in out]

def all_variants(rows):
    s = set()
    cur = rows
    for _ in range(4):
        s.add(normalize(cur))
        s.add(normalize(reflect(cur)))
        cur = rotate(cur)
    return s

def make_box_goal_pairs(width, height, num_pairs, seed_extra=0):
    """Create a simple room with boxes and goals in matching positions."""
    r = random.Random(seed_extra)
    rows = [['#'] * width for _ in range(height)]
    for y in range(1, height - 1):
        for x in range(1, width - 1):
            rows[y][x] = ' '
    # Place boxes and goals
    positions = [(x, y) for y in range(1, height - 1) for x in range(1, width - 1)]
    r.shuffle(positions)
    box_positions = positions[:num_pairs]
    goal_positions = positions[num_pairs:2*num_pairs]
    for (x, y) in box_positions:
        rows[y][x] = '$'
    for (x, y) in goal_positions:
        rows[y][x] = '.'
    # Player
    player_pos = positions[2*num_pairs]
    rows[player_pos[1]][player_pos[0]] = '@'
    return [''.join(r) for r in rows]

def make_corridor_level(seed_extra=0):
    """A corridor level: player pushes boxes down a hallway."""
    r = random.Random(seed_extra)
    w = r.randint(7, 12)
    h = 5
    rows = [['#'] * w for _ in range(h)]
    for x in range(1, w - 1):
        rows[1][x] = ' '
        rows[2][x] = ' '
        rows[3][x] = ' '
    # Boxes on left, goals on right
    num = min(3, (w - 4) // 2)
    for i in range(num):
        rows[2][2 + i] = '$'
        rows[2][w - 3 - i] = '.'
    rows[2][1] = '@'
    return [''.join(r) for r in rows]

def make_symmetric_level(seed_extra=0):
    """Vertically symmetric level."""
    r = random.Random(seed_extra)
    w = r.choice([9, 11, 13])
    h = r.choice([7, 9])
    half_w = w // 2
    rows = [['#'] * w for _ in range(h)]
    for y in range(1, h - 1):
        for x in range(1, w - 1):
            rows[y][x] = ' '
    # Add some internal walls symmetrically
    for _ in range(r.randint(1, 3)):
        wx = r.randint(2, w - 3)
        wy = r.randint(2, h - 3)
        if wx != half_w:
            rows[wy][wx] = '#'
            rows[wy][w - 1 - wx] = '#'
    # Boxes and goals symmetric
    num = r.randint(2, 4)
    placed = 0
    for y in range(1, h - 1):
        for x in range(1, half_w):
            if placed >= num:
                break
            if rows[y][x] == ' ' and rows[y][w-1-x] == ' ':
                rows[y][x] = '$'
                rows[y][w-1-x] = '.'
                placed += 1
        if placed >= num:
            break
    # Player in center
    rows[h//2][half_w] = '@'
    return [''.join(r) for r in rows]

def make_room_level(seed_extra=0):
    """A room with internal walls."""
    r = random.Random(seed_extra)
    w = r.choice([9, 11, 13])
    h = r.choice([7, 9, 11])
    rows = [['#'] * w for _ in range(h)]
    for y in range(1, h - 1):
        for x in range(1, w - 1):
            rows[y][x] = ' '
    # Internal walls
    for _ in range(r.randint(2, 5)):
        wx = r.randint(2, w - 3)
        wy = r.randint(2, h - 3)
        rows[wy][wx] = '#'
    # Boxes and goals
    positions = [(x, y) for y in range(1, h - 1) for x in range(1, w - 1) if rows[y][x] == ' ']
    r.shuffle(positions)
    num = min(r.randint(2, 5), len(positions) // 3)
    for i in range(num):
        rows[positions[i][1]][positions[i][0]] = '$'
        rows[positions[i + num][1]][positions[i + num][0]] = '.'
    rows[positions[2*num][1]][positions[2*num][0]] = '@'
    return [''.join(r) for r in rows]

def make_deadlock_free_room(w, h, num_boxes, seed_extra=0):
    """A simple open room - always solvable."""
    r = random.Random(seed_extra)
    rows = [['#'] * w for _ in range(h)]
    for y in range(1, h - 1):
        for x in range(1, w - 1):
            rows[y][x] = ' '
    positions = [(x, y) for y in range(1, h - 1) for x in range(1, w - 1)]
    r.shuffle(positions)
    for i in range(num_boxes):
        rows[positions[i][1]][positions[i][0]] = '$'
        rows[positions[i + num_boxes][1]][positions[i + num_boxes][0]] = '.'
    rows[positions[2*num_boxes][1]][positions[2*num_boxes][0]] = '@'
    return [''.join(r) for r in rows]

def make_corner_level(seed_extra=0):
    """L-shaped corridor level."""
    r = random.Random(seed_extra)
    w = r.randint(9, 14)
    h = r.randint(7, 10)
    rows = [['#'] * w for _ in range(h)]
    # L-shaped path
    for x in range(1, w - 1):
        rows[1][x] = ' '
    for y in range(1, h - 1):
        rows[y][w - 2] = ' '
    # Box and goal
    rows[1][2] = '$'
    rows[h - 2][w - 2] = '.'
    rows[1][1] = '@'
    return [''.join(r) for r in rows]

def make_double_room(seed_extra=0):
    """Two rooms connected by a corridor."""
    r = random.Random(seed_extra)
    w = r.randint(11, 15)
    h = r.randint(7, 9)
    rows = [['#'] * w for _ in range(h)]
    # Left room
    for y in range(1, h - 1):
        for x in range(1, w // 2):
            rows[y][x] = ' '
    # Right room
    for y in range(1, h - 1):
        for x in range(w // 2 + 1, w - 1):
            rows[y][x] = ' '
    # Corridor
    rows[h // 2][w // 2] = ' '
    rows[h // 2][w // 2 + 1] = ' '
    # Box in left, goal in right
    rows[2][2] = '$'
    rows[h - 3][w - 3] = '.'
    rows[2][w - 3] = '@'
    return [''.join(r) for r in rows]

def make_cross_level(seed_extra=0):
    """Cross-shaped level."""
    r = random.Random(seed_extra)
    w = r.choice([11, 13, 15])
    h = r.choice([9, 11])
    rows = [['#'] * w for _ in range(h)]
    cx = w // 2
    cy = h // 2
    for x in range(1, w - 1):
        rows[cy][x] = ' '
    for y in range(1, h - 1):
        rows[y][cx] = ' '
    # Boxes on arms
    rows[cy][2] = '$'
    rows[cy][w - 3] = '.'
    rows[2][cx] = '$'
    rows[h - 3][cx] = '.'
    rows[cy][cx] = '@'
    return [''.join(r) for r in rows]

def make_spiral_level(seed_extra=0):
    """Simple spiral-ish level."""
    r = random.Random(seed_extra)
    w = r.choice([9, 11])
    h = r.choice([9, 11])
    rows = [['#'] * w for _ in range(h)]
    # Create a spiral path
    for x in range(1, w - 1):
        rows[1][x] = ' '
    for y in range(1, h - 1):
        rows[y][w - 2] = ' '
    for x in range(1, w - 1):
        rows[h - 2][x] = ' '
    for y in range(2, h - 2):
        rows[y][1] = ' '
    # Inner
    for x in range(2, w - 2):
        rows[3][x] = ' '
    rows[3][2] = '$'
    rows[h - 3][w - 3] = '.'
    rows[2][2] = '@'
    return [''.join(r) for r in rows]

def make_narrow_level(seed_extra=0):
    """Narrow vertical level."""
    r = random.Random(seed_extra)
    w = 5
    h = r.randint(9, 13)
    rows = [['#'] * w for _ in range(h)]
    for y in range(1, h - 1):
        rows[y][1] = ' '
        rows[y][2] = ' '
        rows[y][3] = ' '
    num = min(3, h - 6)
    for i in range(num):
        rows[2 + i * 2][2] = '$'
        rows[h - 3 - i * 2][2] = '.'
    rows[1][2] = '@'
    return [''.join(r) for r in rows]

def make_diamond_level(seed_extra=0):
    """Diamond-shaped open area."""
    r = random.Random(seed_extra)
    size = r.choice([7, 9])
    rows = []
    mid = size // 2
    for y in range(size):
        row = []
        for x in range(size):
            dx = abs(x - mid)
            dy = abs(y - mid)
            if dx + dy <= mid + 1:
                row.append(' ')
            else:
                row.append('#')
        rows.append(row)
    # Ensure borders are walls
    for x in range(size):
        rows[0][x] = '#'
        rows[size-1][x] = '#'
    for y in range(size):
        rows[y][0] = '#'
        rows[y][size-1] = '#'
    # Box and goal
    rows[mid - 1][mid - 1] = '$'
    rows[mid + 1][mid + 1] = '.'
    rows[mid][mid] = '@'
    return [''.join(r) for r in rows]

# Generator functions pool
generators = [
    make_box_goal_pairs,
    make_corridor_level,
    make_symmetric_level,
    make_room_level,
    make_deadlock_free_room,
    make_corner_level,
    make_double_room,
    make_cross_level,
    make_spiral_level,
    make_narrow_level,
    make_diamond_level,
]

def generate_batch(count, existing_variants):
    """Generate levels, ensuring uniqueness."""
    levels = []
    seen = set(existing_variants)
    attempts = 0
    max_attempts = 5000
    
    while len(levels) < count and attempts < max_attempts:
        attempts += 1
        gen = random.choice(generators)
        seed = random.randint(1, 100000)
        try:
            lv = gen(seed)
            if not lv or len(lv) < 3:
                continue
            # Validate: count boxes, goals, player
            boxes = 0
            goals = 0
            player = 0
            for r in lv:
                for c in r:
                    if c == '$':
                        boxes += 1
                    elif c == '.':
                        goals += 1
                    elif c == '@':
                        player += 1
            if boxes != goals or player != 1:
                continue
            if boxes < 1 or boxes > 6:
                continue
            # Check uniqueness
            variants = all_variants(lv)
            if any(v in seen for v in variants):
                continue
            # Add to seen
            for v in variants:
                seen.add(v)
            levels.append(lv)
        except Exception:
            continue
    
    return levels

def main():
    # Load existing levels from the HTML
    with open('sokoban.html', 'r') as f:
        html = f.read()
    
    # Extract existing LEVELS array
    import re
    m = re.search(r'var LEVELS = (\[.*?\]);', html, re.DOTALL)
    if not m:
        print("Could not find LEVELS array")
        return
    
    existing_str = m.group(1)
    # Parse the existing levels
    existing_levels = []
    # Simple parsing: each level is an array of strings
    # The format is: ["row1", "row2", ...]
    level_blocks = re.findall(r'\[(?:"[^"]*",?\s*)+\]', existing_str)
    for block in level_blocks:
        rows = re.findall(r'"([^"]*)"', block)
        existing_levels.append(rows)
    
    print(f"Found {len(existing_levels)} existing levels")
    
    # Compute existing variants
    existing_variants = set()
    for lv in existing_levels:
        for v in all_variants(lv):
            existing_variants.add(v)
    
    # Generate 100 new levels
    new_levels = generate_batch(100, existing_variants)
    print(f"Generated {len(new_levels)} new levels")
    
    if len(new_levels) < 100:
        print(f"WARNING: Only generated {len(new_levels)} levels, wanted 100")
    
    # Format new levels as JS array
    new_levels_js = []
    for lv in new_levels:
        rows_str = ', '.join(f'"{r}"' for r in lv)
        new_levels_js.append(f'[{rows_str}]')
    
    # Insert into the LEVELS array
    # Find the closing of the LEVELS array
    # The existing array ends with ];
    # We need to add our new levels before the ];
    
    # Replace the LEVELS array
    new_array_content = existing_str.rstrip()
    if new_array_content.endswith('];'):
        new_array_content = new_array_content[:-2]
    elif new_array_content.endswith(']'):
        new_array_content = new_array_content[:-1]
    
    # Add comma if needed
    if not new_array_content.rstrip().endswith(','):
        new_array_content += ','
    
    new_array_content += '\n' + ',\n'.join(new_levels_js) + '\n];'
    
    new_html = html.replace('var LEVELS = ' + existing_str, 'var LEVELS = ' + new_array_content)
    
    with open('sokoban.html', 'w') as f:
        f.write(new_html)
    
    print("Updated sokoban.html")
    
    # Verify
    with open('sokoban.html', 'r') as f:
        content = f.read()
    m2 = re.search(r'var LEVELS = (\[.*?\]);', content, re.DOTALL)
    if m2:
        all_blocks = re.findall(r'\[(?:"[^"]*",?\s*)+\]', m2.group(1))
        print(f"Total levels in file: {len(all_blocks)}")

if __name__ == '__main__':
    main()
