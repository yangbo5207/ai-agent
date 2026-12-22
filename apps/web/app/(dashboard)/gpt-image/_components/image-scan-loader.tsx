import type { CSSProperties } from "react"
import styles from "./image-scan-loader.module.css"

function randomUnit(index: number, salt: number) {
  let value = Math.imul(index + 1, 0x45d9f3b) ^ Math.imul(salt + 11, 0x27d4eb2d)
  value = Math.imul(value ^ (value >>> 16), 0x45d9f3b)
  value = Math.imul(value ^ (value >>> 16), 0x45d9f3b)
  return ((value ^ (value >>> 16)) >>> 0) / 4294967296
}

const points = Array.from({ length: 13 * 21 }, (_, index) => ({
  accent: randomUnit(index, 6) > 0.93,
  delay: `${Math.round(-randomUnit(index, 1) * 7200)}ms`,
  duration: `${Math.round(1700 + randomUnit(index, 2) * 2500)}ms`,
  intensity: (0.58 + randomUnit(index, 3) * 0.28).toFixed(2),
  pattern: Math.floor(randomUnit(index, 5) * 6),
  scale: (1.16 + randomUnit(index, 4) * 0.1).toFixed(2),
}))

export function ImageScanLoader() {
  return <div className={`${styles.root} text-primary`} aria-hidden="true"><div className={styles.matrix}>
    {points.map((point, index) => <span key={index} className={styles.dot} data-accent={point.accent} data-pattern={point.pattern} style={{
      "--scan-delay": point.delay, "--scan-duration": point.duration,
      "--scan-intensity": point.intensity, "--scan-scale": point.scale,
    } as CSSProperties} />)}
  </div></div>
}
