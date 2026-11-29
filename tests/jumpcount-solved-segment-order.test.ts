import { expect, test } from "bun:test"
import { AstarPatternPathFinderJumpCount } from "lib/algos/AstarPatternPathFinderJumpCount"
import { processObstacles } from "lib/algos/preprocessObstacles"

test("preserves solved segment order and jumpsFromA when expanding a trailing unsolved segment", () => {
  const pf = new AstarPatternPathFinderJumpCount()
  pf.processedObstacles = processObstacles([
    {
      type: "rect",
      layers: ["top"],
      center: { x: 7.5, y: 0 },
      width: 1,
      height: 1,
      connectedTo: [],
    },
  ])
  pf.obstacleMask = [true]
  pf.openSet.push({
    parentProjectedPattern: null,
    parentSegmentIndex: -1,
    unsolvedSegments: [
      {
        A: { x: 0, y: 0, l: 0 },
        B: { x: 10, y: 0, l: 0 },
        hasCollision: true,
        depth: 0,
        distance: 10,
        jumpsFromA: 0,
      },
    ],
    solvedSegments: [],
    patternDefinitionsUsed: {},
    g: 0,
    h: 10,
    f: 11,
  })

  const solved = pf.solve()
  expect(solved).not.toBeNull()
  const segments = solved ? solved.solvedSegments : []
  expect(segments.map((s) => s.jumpsFromA)).toEqual(
    segments.map((_, idx) => idx),
  )
  expect(segments[0]?.A).toMatchObject({ x: 0, y: 0 })
  expect(segments.at(-1)?.B).toMatchObject({ x: 10, y: 0 })
  for (let i = 1; i < segments.length; i++) {
    const prev = segments[i - 1]
    const curr = segments[i]
    expect(curr?.A.x).toBeCloseTo(prev ? prev.B.x : 0, 6)
    expect(curr?.A.y).toBeCloseTo(prev ? prev.B.y : 0, 6)
  }
})
