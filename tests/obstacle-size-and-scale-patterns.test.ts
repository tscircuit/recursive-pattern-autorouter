import { describe, expect, test } from "bun:test"
import { AstarPatternPathFinder } from "lib/algos/AstarPatternPathFinder"
import { AstarPatternPathFinderJumpCount } from "lib/algos/AstarPatternPathFinderJumpCount"
import {
  doesIntersect,
  filterPatternsForObstacle,
  findObstacleIntersection,
} from "lib/algos/doesIntersect"
import { processObstacles } from "lib/algos/preprocessObstacles"
import {
  asymDoubleBend2,
  doubleBend,
  flippedAsymDoubleBend2,
  flippedDoubleBend,
  flippedUltraWideArrow,
  flippedWideArrow,
  singleLayerPatternSet,
  ultraWideArrow,
  wideArrow,
} from "lib/patterns"
import {
  calibrateScalePatternSets,
  defaultScalePatternBuckets,
  getPatternsForScale,
} from "lib/patterns/scalePatterns"
import { solveForLineRecursive } from "lib/solvers/RecursivePatternAutorouter/solveForLineRecursive"

describe("obstacle size intersection & pattern filtering (#2)", () => {
  test("findObstacleIntersection returns obstacle dimensions and directional clearances", () => {
    const obstacles = processObstacles([
      {
        type: "rect",
        layers: ["top"],
        center: { x: 5, y: 1 },
        width: 2,
        height: 4,
        connectedTo: [],
      },
    ])
    const mask = [true]
    const A = { x: 0, y: 0, l: 0 }
    const B = { x: 10, y: 0, l: 0 }

    const hit = findObstacleIntersection(A, B, obstacles, mask)
    expect(hit).not.toBeNull()
    expect(hit!.obstacleIndex).toBe(0)
    expect(hit!.width).toBeCloseTo(2, 6)
    expect(hit!.height).toBeCloseTo(4, 6)
    expect(hit!.perpendicularSpan).toBeCloseTo(4, 6)
    expect(hit!.parallelSpan).toBeCloseTo(2, 6)
    // Obstacle spans y in [-1, 3], segment is on y=0 => +ortho needs 3, -ortho needs 1
    expect(hit!.clearancePositive).toBeCloseTo(3, 6)
    expect(hit!.clearanceNegative).toBeCloseTo(1, 6)
    expect(hit!.minClearance).toBeCloseTo(1, 6)

    // Non-intersecting segment returns null and matches doesIntersect
    const clearA = { x: 0, y: 5, l: 0 }
    const clearB = { x: 10, y: 5, l: 0 }
    expect(findObstacleIntersection(clearA, clearB, obstacles, mask)).toBeNull()
    expect(doesIntersect(clearA, clearB, obstacles, mask)).toBe(false)
  })

  test("filterPatternsForObstacle drops patterns unable to overcome obstacle and detects dead ends", () => {
    // Segment length 10 along x-axis; obstacle centered at (5,0) with height 8 => clearance 4 on each side.
    // ultraWideArrow (y=1/8 => 1.25) and wideArrow/doubleBend (y=1/3 => 3.33) cannot clear 4 in one jump.
    // asymDoubleBend2 (y=2/3 => 6.67) can clear 4.
    const obstacles = processObstacles([
      {
        type: "rect",
        layers: ["top"],
        center: { x: 5, y: 0 },
        width: 1,
        height: 8,
        connectedTo: [],
      },
    ])
    const hit = findObstacleIntersection(
      { x: 0, y: 0, l: 0 },
      { x: 10, y: 0, l: 0 },
      obstacles,
      [true],
    )!
    expect(hit).not.toBeNull()

    const filtered = filterPatternsForObstacle(singleLayerPatternSet, 10, hit)
    expect(filtered).toContain(asymDoubleBend2)
    expect(filtered).toContain(flippedAsymDoubleBend2)
    expect(filtered).not.toContain(ultraWideArrow)
    expect(filtered).not.toContain(flippedUltraWideArrow)
    expect(filtered).not.toContain(wideArrow)
    expect(filtered).not.toContain(flippedWideArrow)
    expect(filtered).not.toContain(doubleBend)
    expect(filtered).not.toContain(flippedDoubleBend)

    // Insurmountable wall obstacle (height 100 vs segment length 10) => dead end ([])
    const wall = processObstacles([
      {
        type: "rect",
        layers: ["top"],
        center: { x: 5, y: 0 },
        width: 2,
        height: 100,
        connectedTo: [],
      },
    ])
    const wallHit = findObstacleIntersection(
      { x: 0, y: 0, l: 0 },
      { x: 10, y: 0, l: 0 },
      wall,
      [true],
    )!
    const deadEnd = filterPatternsForObstacle(
      singleLayerPatternSet,
      10,
      wallHit,
    )
    expect(deadEnd).toEqual([])
  })

  test("AstarPatternPathFinder gives up early on insurmountable dead-end wall", () => {
    const finder = new AstarPatternPathFinder()
    finder.processedObstacles = processObstacles([
      {
        type: "rect",
        layers: ["top"],
        center: { x: 5, y: 0 },
        width: 1,
        height: 200,
        connectedTo: [],
      },
    ])
    finder.obstacleMask = [true]
    finder.init({ A: { x: 0, y: 0, l: 0 }, B: { x: 10, y: 0, l: 0 } })

    const result = finder.solve()
    expect(result).toBeNull()
    // Without dead-end filtering it burns all 1000 iterations; with filtering it stops immediately
    expect(finder.iterations).toBeLessThan(10)
  })

  test("AstarPatternPathFinder and solveForLineRecursive route cleanly around medium obstacle", () => {
    const obstacles = processObstacles([
      {
        type: "rect",
        layers: ["top"],
        center: { x: 5, y: 0 },
        width: 2,
        height: 4,
        connectedTo: [],
      },
    ])
    const mask = [true]

    const finder = new AstarPatternPathFinder()
    finder.processedObstacles = obstacles
    finder.obstacleMask = mask
    finder.init({ A: { x: 0, y: 0, l: 0 }, B: { x: 10, y: 0, l: 0 } })
    const solved = finder.solve()
    expect(solved).not.toBeNull()
    expect(solved!.unsolvedSegments.length).toBe(0)
    expect(solved!.solvedSegments.length).toBeGreaterThan(0)
    for (const seg of solved!.solvedSegments) {
      expect(doesIntersect(seg.A, seg.B, obstacles, mask)).toBe(false)
    }

    const line = solveForLineRecursive(
      { x: 0, y: 0, l: 0 },
      { x: 10, y: 0, l: 0 },
      {
        processedObstacles: obstacles,
        obstacleMask: mask,
        patterns: singleLayerPatternSet,
      },
    )
    expect(line).not.toBeNull()
    for (let i = 0; i < line!.length - 1; i++) {
      expect(doesIntersect(line![i]!, line![i + 1]!, obstacles, mask)).toBe(
        false,
      )
    }
  })

  test("AstarPatternPathFinderJumpCount uses obstacle-size dead-end filtering", () => {
    const finder = new AstarPatternPathFinderJumpCount()
    finder.processedObstacles = processObstacles([
      {
        type: "rect",
        layers: ["top"],
        center: { x: 5, y: 0 },
        width: 1,
        height: 200,
        connectedTo: [],
      },
    ])
    finder.obstacleMask = [true]
    finder.openSet.push({
      parentProjectedPattern: null,
      parentSegmentIndex: -1,
      solvedSegments: [],
      unsolvedSegments: [
        {
          A: { x: 0, y: 0, l: 0 },
          B: { x: 10, y: 0, l: 0 },
          distance: 10,
          depth: 0,
          jumpsFromA: 0,
          hasCollision: true,
        },
      ],
      patternDefinitionsUsed: {},
      g: 0,
      h: 10,
      f: 11,
    })

    const result = finder.solve()
    expect(result).toBeNull()
    expect(finder.iterations).toBeLessThan(10)
  })
})

describe("scale-variant patterns & calibration (#2)", () => {
  test("getPatternsForScale selects steeper escape patterns at small scale and shallower patterns at large scale", () => {
    const smallPatterns = getPatternsForScale(1.0)
    const mediumPatterns = getPatternsForScale(5.0)
    const largePatterns = getPatternsForScale(25.0)

    expect(smallPatterns.length).toBeGreaterThan(0)
    expect(mediumPatterns.length).toBeGreaterThan(0)
    expect(largePatterns.length).toBeGreaterThan(0)

    const maxDeflection = (pats: typeof smallPatterns) =>
      Math.max(...pats.flatMap((p) => p.map((pt) => Math.abs(pt.y))))

    // Small-scale patterns must support steeper lateral escapes than large-scale defaults
    expect(maxDeflection(smallPatterns)).toBeGreaterThan(
      maxDeflection(largePatterns),
    )
    expect(smallPatterns).not.toEqual(largePatterns)
    expect(defaultScalePatternBuckets.length).toBeGreaterThanOrEqual(3)
  })

  test("calibrateScalePatternSets ranks patterns per scale bucket from a calibration dataset", () => {
    const dataset = [
      // Small scale (dist = 1.5) with tall obstacle needing steep escape
      {
        A: { x: 0, y: 0, l: 0 },
        B: { x: 1.5, y: 0, l: 0 },
        obstacles: processObstacles([
          {
            type: "rect",
            layers: ["top"],
            center: { x: 0.75, y: 0 },
            width: 0.3,
            height: 1.6,
            connectedTo: [],
          },
        ]),
      },
      // Large scale (dist = 20) with small obstacle cleared cleanly by shallow pattern
      {
        A: { x: 0, y: 0, l: 0 },
        B: { x: 20, y: 0, l: 0 },
        obstacles: processObstacles([
          {
            type: "rect",
            layers: ["top"],
            center: { x: 10, y: 0 },
            width: 1,
            height: 1.5,
            connectedTo: [],
          },
        ]),
      },
    ]

    const calibrated = calibrateScalePatternSets(dataset)
    const smallSet = getPatternsForScale(1.5, calibrated)
    const largeSet = getPatternsForScale(20, calibrated)

    // Calibrated small-scale bucket must include a pattern capable of clearing the 1.6-tall obstacle at dist=1.5
    const smallHit = findObstacleIntersection(
      dataset[0]!.A,
      dataset[0]!.B,
      dataset[0]!.obstacles,
      [true],
    )!
    expect(
      filterPatternsForObstacle(smallSet, 1.5, smallHit).length,
    ).toBeGreaterThan(0)

    // Calibrated large-scale bucket prefers low-detour shallow pattern first
    const firstLargeMaxY = Math.max(...largeSet[0]!.map((pt) => Math.abs(pt.y)))
    expect(firstLargeMaxY).toBeLessThanOrEqual(1 / 3 + 1e-9)
  })

  test("AstarPatternPathFinder with useScaleVariantPatterns solves small-scale tight obstacle", () => {
    // At dist = 1.5 with height = 2.0 obstacle (clearance = 1.0 > 1.5 * 2/3 = 1.0),
    // default singleLayerPatternSet max y=2/3 cannot clear in 1 jump,
    // whereas scale-calibrated small patterns include arrow1 (y=1.0 => reach 1.5 > 1.0).
    const obstacles = processObstacles([
      {
        type: "rect",
        layers: ["top"],
        center: { x: 0.75, y: 0 },
        width: 0.2,
        height: 2.0,
        connectedTo: [],
      },
    ])
    const finder = new AstarPatternPathFinder()
    finder.useScaleVariantPatterns = true
    finder.processedObstacles = obstacles
    finder.obstacleMask = [true]
    finder.init({ A: { x: 0, y: 0, l: 0 }, B: { x: 1.5, y: 0, l: 0 } })

    const solved = finder.solve()
    expect(solved).not.toBeNull()
    expect(solved!.unsolvedSegments.length).toBe(0)
    expect(finder.iterations).toBeLessThan(20)
  })
})
