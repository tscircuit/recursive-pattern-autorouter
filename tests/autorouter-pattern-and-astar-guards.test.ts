import { describe, expect, test } from "bun:test"
import { GeneralizedAstar } from "lib/algos/GeneralizedAstar"
import { processObstacles } from "lib/algos/preprocessObstacles"
import { projectPattern } from "lib/patterns/projectPattern"
import { RecursivePatternAutorouter } from "lib/solvers/RecursivePatternAutorouter/RecursivePatternAutorouter"
import type { Obstacle, SimpleRouteJson } from "lib/types/SimpleRouteJson"

describe("projectPattern", () => {
  test("returns finite points when A and B coincide instead of NaN", () => {
    const pts = projectPattern({ x: 3, y: 4, l: 0 }, { x: 3, y: 4, l: 0 }, [
      { x: 0, y: 0 },
      { x: 0.5, y: 0.5 },
      { x: 1, y: 0 },
    ])

    expect(pts).toHaveLength(3)
    expect(
      pts.every(
        (p) =>
          Number.isFinite(p.x) &&
          Number.isFinite(p.y) &&
          p.x === 3 &&
          p.y === 4,
      ),
    ).toBe(true)
  })
})

describe("GeneralizedAstar", () => {
  test("expands colliding segments without out-of-bounds TypeError and solves around an obstacle", () => {
    const astar = new GeneralizedAstar()
    astar.processedObstacles = processObstacles([
      {
        type: "rect",
        layers: ["top"],
        center: { x: 5, y: 0 },
        width: 2,
        height: 2,
        connectedTo: [],
      },
    ])
    astar.obstacleMask = [true]
    astar.openSet.push({
      parentProjectedPattern: null,
      parentSegmentIndex: -1,
      segments: [
        {
          A: { x: 0, y: 0, l: 0 },
          B: { x: 10, y: 0, l: 0 },
          hasCollision: true,
        },
      ],
      g: 0,
      h: 1,
      f: 1,
    })

    const solved = astar.solve()
    expect(solved).not.toBeNull()
    expect(solved!.segments.length).toBeGreaterThan(1)
    expect(solved!.segments.every((s) => !s.hasCollision)).toBe(true)
  })
})

describe("processObstacles", () => {
  test("normalizes negative dimensions so left <= right and top <= bottom and guards missing connectedTo", () => {
    const [obs] = processObstacles([
      {
        type: "rect",
        layers: ["top"],
        center: { x: 5, y: 5 },
        width: -4,
        height: -6,
        connectedTo: undefined as unknown as string[],
      } as Obstacle,
    ])

    expect(obs.left).toBe(3)
    expect(obs.right).toBe(7)
    expect(obs.top).toBe(2)
    expect(obs.bottom).toBe(8)
    expect(obs.connectedTo).toEqual([])
  })
})

describe("RecursivePatternAutorouter", () => {
  test("skips connections with fewer than 2 points and routes all pairs in multi-point connections", () => {
    const srj: SimpleRouteJson = {
      layerCount: 1,
      minTraceWidth: 0.1,
      obstacles: [],
      bounds: { minX: -10, maxX: 20, minY: -10, maxY: 10 },
      connections: [
        { name: "empty", pointsToConnect: [] },
        { name: "single", pointsToConnect: [{ x: 0, y: 0, layer: "top" }] },
        {
          name: "three_pin",
          pointsToConnect: [
            { x: 0, y: 0, layer: "top" },
            { x: 5, y: 0, layer: "top" },
            { x: 10, y: 0, layer: "top" },
          ],
        },
      ],
    }

    const traces = new RecursivePatternAutorouter(srj).solveForTraces()
    expect(traces).toHaveLength(2)
    expect(traces[0].route[0]).toMatchObject({ x: 0, y: 0 })
    expect(traces[1].route[traces[1].route.length - 1]).toMatchObject({
      x: 10,
      y: 0,
    })
  })
})
