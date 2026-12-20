import type { Obstacle, PointWithLayer } from "lib/types/SimpleRouteJson"

export interface ProcessedObstacle {
  center: { x: number; y: number }
  width: number
  height: number
  halfWidth: number
  halfHeight: number
  left: number
  right: number
  top: number
  bottom: number
  connectedTo: string[]
}
/**
 * Preprocess obstacles to create optimized data structure
 * @param {Array<{center: {x: number, y: number}, width: number, height: number}>} obstacles
 * @returns {Array<Object>} Processed obstacles with precomputed values
 */
export const processObstacles = (
  obstacles: Obstacle[],
): ProcessedObstacle[] => {
  return obstacles.map((obs) => {
    const width = Math.abs(obs.width)
    const height = Math.abs(obs.height)
    const halfWidth = width / 2
    const halfHeight = height / 2
    return {
      center: { x: obs.center.x, y: obs.center.y },
      width,
      height,
      // Precompute half dimensions and bounds
      halfWidth,
      halfHeight,
      left: obs.center.x - halfWidth,
      right: obs.center.x + halfWidth,
      top: obs.center.y - halfHeight,
      bottom: obs.center.y + halfHeight,
      connectedTo: Array.isArray(obs.connectedTo) ? obs.connectedTo : [],
    }
  })
}
