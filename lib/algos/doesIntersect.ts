import type { PatternDefinition } from "lib/patterns"
import type { PointWithLayer2 } from "lib/types/SimpleRouteJson"
import type { ProcessedObstacle } from "./preprocessObstacles"

export interface ObstacleIntersection {
  obstacle: ProcessedObstacle
  obstacleIndex: number
  width: number
  height: number
  /** Total obstacle extent perpendicular to segment AB */
  perpendicularSpan: number
  /** Total obstacle extent parallel to segment AB */
  parallelSpan: number
  /** Perpendicular distance along +ortho needed to clear this obstacle */
  clearancePositive: number
  /** Perpendicular distance along -ortho needed to clear this obstacle */
  clearanceNegative: number
  /** Minimum perpendicular detour distance needed on either side */
  minClearance: number
  /** Signed distance from segment AB to obstacle center along +ortho */
  signedCenterOffset: number
}

/**
 * Find the most constraining obstacle intersecting segment AB, returning its
 * dimensions and directional perpendicular clearances.
 */
export const findObstacleIntersection = (
  A: PointWithLayer2,
  B: PointWithLayer2,
  obstacles: ProcessedObstacle[],
  mask: boolean[],
): ObstacleIntersection | null => {
  const dx = B.x - A.x
  const dy = B.y - A.y
  const segmentLength = Math.sqrt(dx * dx + dy * dy)

  const minX = Math.min(A.x, B.x)
  const maxX = Math.max(A.x, B.x)
  const minY = Math.min(A.y, B.y)
  const maxY = Math.max(A.y, B.y)

  let worstHit: ObstacleIntersection | null = null

  for (let i = 0; i < obstacles.length; i++) {
    if (!mask[i]) continue

    const obs = obstacles[i]
    if (!obs) continue

    // Quick AABB rejection
    if (
      maxX < obs.left ||
      minX > obs.right ||
      maxY < obs.top ||
      minY > obs.bottom
    ) {
      continue
    }

    if (segmentLength === 0) {
      const clearancePositive = obs.bottom - A.y
      const clearanceNegative = A.y - obs.top
      const minClearance = Math.min(clearancePositive, clearanceNegative)
      const hit: ObstacleIntersection = {
        obstacle: obs,
        obstacleIndex: i,
        width: obs.width,
        height: obs.height,
        perpendicularSpan: obs.height,
        parallelSpan: obs.width,
        clearancePositive,
        clearanceNegative,
        minClearance,
        signedCenterOffset: obs.center.y - A.y,
      }
      if (!worstHit || hit.minClearance > worstHit.minClearance) {
        worstHit = hit
      }
      continue
    }

    const normalizedDx = dx / segmentLength
    const normalizedDy = dy / segmentLength

    // Matches orthoVec in projectPattern: (-unitVec.y, unitVec.x)
    const perpDx = -normalizedDy
    const perpDy = normalizedDx

    const rectHalfWidth = obs.halfWidth
    const rectHalfHeight = obs.halfHeight
    const rectProjection =
      Math.abs(rectHalfWidth * perpDx) + Math.abs(rectHalfHeight * perpDy)

    const centerVecX = obs.center.x - A.x
    const centerVecY = obs.center.y - A.y
    const signedCenterOffset = centerVecX * perpDx + centerVecY * perpDy
    const centerProjection = Math.abs(signedCenterOffset)

    if (centerProjection > rectProjection) {
      continue
    }

    const rectProjectionOnLine =
      Math.abs(rectHalfWidth * normalizedDx) +
      Math.abs(rectHalfHeight * normalizedDy)
    const centerProjectionOnLine =
      centerVecX * normalizedDx + centerVecY * normalizedDy

    if (
      centerProjectionOnLine + rectProjectionOnLine < 0 ||
      centerProjectionOnLine - rectProjectionOnLine > segmentLength
    ) {
      continue
    }

    const clearancePositive = Math.max(0, rectProjection + signedCenterOffset)
    const clearanceNegative = Math.max(0, rectProjection - signedCenterOffset)
    const minClearance = Math.min(clearancePositive, clearanceNegative)

    const hit: ObstacleIntersection = {
      obstacle: obs,
      obstacleIndex: i,
      width: obs.width,
      height: obs.height,
      perpendicularSpan: rectProjection * 2,
      parallelSpan: rectProjectionOnLine * 2,
      clearancePositive,
      clearanceNegative,
      minClearance,
      signedCenterOffset,
    }

    if (!worstHit || hit.minClearance > worstHit.minClearance) {
      worstHit = hit
    }
  }

  return worstHit
}

/**
 * Check if line segment AB intersects any applicable obstacles
 */
export const doesIntersect = (
  A: PointWithLayer2,
  B: PointWithLayer2,
  obstacles: ProcessedObstacle[],
  mask: boolean[],
): boolean => {
  return findObstacleIntersection(A, B, obstacles, mask) !== null
}

export interface PatternFilterOptions {
  /**
   * Maximum ratio of obstacle minClearance to max available pattern reach
   * before treating the segment as a dead end and returning [].
   */
  deadEndMultiplier?: number
}

const getPatternLateralExtents = (pattern: PatternDefinition) => {
  let maxPositiveY = 0
  let maxNegativeY = 0
  for (const pt of pattern) {
    if (pt.y > maxPositiveY) maxPositiveY = pt.y
    if (-pt.y > maxNegativeY) maxNegativeY = -pt.y
  }
  return { maxPositiveY, maxNegativeY }
}

/**
 * Filter candidate patterns to those whose lateral reach can overcome the
 * intersected obstacle. Returns [] when the obstacle exceeds the dead-end
 * reach threshold so search can give up early.
 */
export const filterPatternsForObstacle = (
  patterns: PatternDefinition[],
  segmentLength: number,
  intersection: ObstacleIntersection,
  options?: PatternFilterOptions,
): PatternDefinition[] => {
  if (patterns.length === 0 || segmentLength <= 0) return []

  const deadEndMultiplier = options?.deadEndMultiplier ?? 2
  const capable: PatternDefinition[] = []
  let maxAvailableReach = 0

  for (const pattern of patterns) {
    const { maxPositiveY, maxNegativeY } = getPatternLateralExtents(pattern)
    const posReach = maxPositiveY * segmentLength
    const negReach = maxNegativeY * segmentLength
    const bestReach = Math.max(posReach, negReach)
    if (bestReach > maxAvailableReach) maxAvailableReach = bestReach

    const clearsPositive =
      posReach > 0 && posReach > intersection.clearancePositive
    const clearsNegative =
      negReach > 0 && negReach > intersection.clearanceNegative

    if (clearsPositive || clearsNegative) {
      capable.push(pattern)
    }
  }

  if (capable.length > 0) {
    return capable
  }

  if (intersection.minClearance > maxAvailableReach * deadEndMultiplier) {
    return []
  }

  // Within multi-step reach: keep only the widest-reach patterns
  const minFallbackReach = maxAvailableReach * 0.75
  return patterns.filter((pattern) => {
    const { maxPositiveY, maxNegativeY } = getPatternLateralExtents(pattern)
    return (
      Math.max(maxPositiveY, maxNegativeY) * segmentLength >= minFallbackReach
    )
  })
}
