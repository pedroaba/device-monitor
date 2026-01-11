import { execSync } from 'child_process'
import os from 'os'

/**
 * Obtém uso de memória preciso no macOS usando vm_stat
 * (mesmo método usado pelo Activity Monitor)
 */
export function getMacOSMemoryUsage(): number {
  try {
    const total = os.totalmem()
    const vmStat = execSync('vm_stat', { encoding: 'utf8' })

    const pageSize = 4096 // bytes por página no macOS
    const lines = vmStat.split('\n')

    let active = 0
    let wired = 0
    let compressed = 0

    lines.forEach((line) => {
      if (line.includes('Pages active')) {
        const match = line.match(/Pages active:\s+([\d.]+)/)
        if (match) active = parseInt(match[1].replace(/\./g, ''))
      } else if (line.includes('Pages wired down')) {
        const match = line.match(/Pages wired down:\s+([\d.]+)/)
        if (match) wired = parseInt(match[1].replace(/\./g, ''))
      } else if (line.includes('Pages occupied by compressor')) {
        const match = line.match(/Pages occupied by compressor:\s+([\d.]+)/)
        if (match) compressed = parseInt(match[1].replace(/\./g, ''))
      }
    })

    // Activity Monitor calcula: App Memory + Wired + Compressed
    const usedPages = active + wired + compressed
    const usedBytes = usedPages * pageSize
    const usedGB = (usedBytes / (1024 * 1024 * 1024)).toFixed(2)
    const totalGB = (total / (1024 * 1024 * 1024)).toFixed(2)
    const percent = ((usedBytes / total) * 100).toFixed(2)

    console.log(`[Memory macOS] Active: ${active}, Wired: ${wired}, Compressed: ${compressed}`)
    console.log(`[Memory macOS] Used: ${usedGB} GB / ${totalGB} GB = ${percent}%`)

    return Number(percent)
  } catch (error) {
    console.error('[Memory macOS] Error reading vm_stat:', error)
    // Fallback
    const free = os.freemem()
    const total = os.totalmem()
    const used = total - free
    return Number(((used / total) * 100).toFixed(2))
  }
}
