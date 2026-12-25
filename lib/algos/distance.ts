export const distance = (
  a: { x: number; y: number },
  b: { x: number; y: number },
) => {
  return Math.sqrt((a.x - b.x) ** 2 + (a.y - b.y) ** 2)
}
