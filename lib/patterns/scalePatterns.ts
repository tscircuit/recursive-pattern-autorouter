import { distance } from "lib/algos/distance"
import { doesIntersect } from "lib/algos/doesIntersect"
import type { ProcessedObstacle } from "lib/algos/preprocessObstacles"
import {
  arrow1,
  arrow2,
  asymDoubleBend2,
  doubleBend,
  flippedArrow1,
  flippedArrow2,
  flippedAsymDoubleBend2,
  flippedDoubleBend,
  flippedHardLeft,
  flippedOvertake1,
  flippedOvertake2,
  flippedUltraWideArrow,
  flippedWideArrow,
  hardLeft,
  overtake1,
  overtake2,
  type PatternDefinition,
  ultraWideArrow,
  wideArrow,
} from "lib/patterns"
import { projectPattern } from "lib/patterns/projectPattern"
import type { PointWithLayer2 } from "lib/types/SimpleRouteJson"

export interface ScalePatternBucket {
  /** Inclusive upper bound on segment length for this scale bucket */
  maxSegmentLength: number
  patterns: PatternDefinition[]
}

export interface ScaleCalibrationCase {
  A: PointWithLayer2
  B: PointWithLayer2
  obstacles: ProcessedObstacle[]
  obstacleMask?: boolean[]
}

/**
 * Default scale-calibrated pattern sets:
 * - Small scale (<= 2): steeper escape patterns for tight pad/obstacle clearances
 * - Medium scale (<= 8): balanced general-purpose routing patterns
 * - Large scale (> 8): shallow low-detour patterns to avoid wide board-level swings
 */
export const defaultScalePatternBuckets: ScalePatternBucket[] = [
  {
    maxSegmentLength: 2,
    patterns: [
      arrow1,
      flippedArrow1,
      asymDoubleBend2,
      flippedAsymDoubleBend2,
      overtake2,
      flippedOvertake2,
      hardLeft,
      flippedHardLeft,
      wideArrow,
      flippedWideArrow,
      arrow2,
      flippedArrow2,
    ],
  },
  {
    maxSegmentLength: 8,
    patterns: [
      wideArrow,
      flippedWideArrow,
      doubleBend,
      flippedDoubleBend,
      asymDoubleBend2,
      flippedAsymDoubleBend2,
      overtake1,
      flippedOvertake1,
      overtake2,
      flippedOvertake2,
    ],
  },
  {
    maxSegmentLength: Number.POSITIVE_INFINITY,
    patterns: [
      ultraWideArrow,
      flippedUltraWideArrow,
      wideArrow,
      flippedWideArrow,
      doubleBend,
      flippedDoubleBend,
      asymDoubleBend2,
      flippedAsymDoubleBend2,
    ],
  },
]

export const allCalibratablePatterns: PatternDefinition[] = [
  ultraWideArrow,
  flippedUltraWideArrow,
  wideArrow,
  flippedWideArrow,
  doubleBend,
  flippedDoubleBend,
  hardLeft,
  flippedHardLeft,
  overtake1,
  flippedOvertake1,
  overtake2,
  flippedOvertake2,
  asymDoubleBend2,
  flippedAsymDoubleBend2,
  arrow1,
  flippedArrow1,
  arrow2,
  flippedArrow2,
]

export const getPatternsForScale = (
  segmentLength: number,
  buckets: ScalePatternBucket[] = defaultScalePatternBuckets,
): PatternDefinition[] => {
  for (const bucket of buckets) {
    if (segmentLength <= bucket.maxSegmentLength) {
      return bucket.patterns
    }
  }
  return buckets[buckets.length - 1]?.patterns ?? []
}

const computeProjectedLength = (points: PointWithLayer2[]) => {
  let total = 0
  for (let i = 0; i < points.length - 1; i++) {
    total += distance(points[i]!, points[i + 1]!)
  }
  return total
}

/**
 * Calibrate per-scale pattern rankings against a dataset of routing segments
 * and obstacles. Patterns that clear more cases with shorter detours are ranked
 * first in each scale bucket; buckets with no dataset cases keep defaults.
 */
export const calibrateScalePatternSets = (
  dataset: ScaleCalibrationCase[],
  options?: {
    thresholds?: number[]
    candidatePatterns?: PatternDefinition[]
    maxPatternsPerBucket?: number
  },
): ScalePatternBucket[] => {
  const thresholds = options?.thresholds ?? [2, 8, Number.POSITIVE_INFINITY]
  const candidates = options?.candidatePatterns ?? allCalibratablePatterns
  const maxPatternsPerBucket = options?.maxPatternsPerBucket ?? 8

  const sortedThresholds = [...thresholds].sort((a, b) => a - b)
  if (
    sortedThresholds[sortedThresholds.length - 1] !== Number.POSITIVE_INFINITY
  ) {
    sortedThresholds.push(Number.POSITIVE_INFINITY)
  }

  return sortedThresholds.map((maxSegmentLength, bucketIdx) => {
    const minExclusive = bucketIdx === 0 ? -1 : sortedThresholds[bucketIdx - 1]!
    const bucketCases = dataset.filter((item) => {
      const len = distance(item.A, item.B)
      return len > minExclusive && len <= maxSegmentLength
    })

    if (bucketCases.length === 0) {
      return {
        maxSegmentLength,
        patterns: getPatternsForScale(
          maxSegmentLength === Number.POSITIVE_INFINITY
            ? minExclusive > 0
              ? minExclusive + 1
              : 10
            : maxSegmentLength,
        ),
      }
    }

    const scored = candidates.map((pattern) => {
      let cleared = 0
      let lengthRatioSum = 0

      for (const sample of bucketCases) {
        const mask = sample.obstacleMask ?? sample.obstacles.map(() => true)
        const baseLen = Math.max(distance(sample.A, sample.B), 1e-9)
        const pts = projectPattern(sample.A, sample.B, pattern)
        let hasHit = false
        for (let i = 0; i < pts.length - 1; i++) {
          if (doesIntersect(pts[i]!, pts[i + 1]!, sample.obstacles, mask)) {
            hasHit = true
            break
          }
        }
        if (!hasHit) {
          cleared++
          lengthRatioSum += computeProjectedLength(pts) / baseLen
        }
      }

      const avgClearedRatio =
        cleared > 0 ? lengthRatioSum / cleared : Number.POSITIVE_INFINITY
      return { pattern, cleared, avgClearedRatio }
    })

    scored.sort((a, b) => {
      if (b.cleared !== a.cleared) return b.cleared - a.cleared
      return a.avgClearedRatio - b.avgClearedRatio
    })

    const selected = scored
      .filter((s) => s.cleared > 0)
      .slice(0, maxPatternsPerBucket)
      .map((s) => s.pattern)

    return {
      maxSegmentLength,
      patterns:
        selected.length > 0
          ? selected
          : scored.slice(0, maxPatternsPerBucket).map((s) => s.pattern),
    }
  })
}
