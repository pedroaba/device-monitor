// src/main/workers/monitor-registry.ts
import os from 'os'

export type MonitorFunction = () => number | Promise<number>

export enum MonitorType {
  CPU = 'cpu',
  MEMORY = 'memory',
  DISK = 'disk',
  NETWORK = 'network',
}

// Registry de todas as funções de monitoramento
// Usado para referência e validação no processo principal
export class MonitorRegistry {
  private static monitorFunctions: Record<string, MonitorFunction> = {
    [MonitorType.CPU]: () => {
      const cpus = os.cpus()
      const usage = cpus.reduce((acc, cpu) => {
        const total = Object.values(cpu.times).reduce((a, b) => a + b)
        const idle = cpu.times.idle
        return acc + (100 - (idle / total) * 100)
      }, 0)
      return Number((usage / cpus.length).toFixed(2))
    },

    [MonitorType.MEMORY]: () => {
      const total = os.totalmem()
      
      if (process.platform === 'darwin') {
        // macOS: usar vm_stat para dados mais precisos
        try {
          const { execSync } = require('child_process')
          const vmStat = execSync('vm_stat').toString()
          
          // Parse vm_stat output
          const pageSize = 4096 // bytes por página no macOS
          const lines = vmStat.split('\n')
          
          let active = 0
          let wired = 0
          let compressed = 0
          
          lines.forEach(line => {
            // Debug: log cada linha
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
          
          console.log(`[Memory Debug] Active: ${active}, Wired: ${wired}, Compressed: ${compressed}`)
          
          // Activity Monitor calcula como: App Memory + Wired + Compressed
          const usedPages = active + wired + compressed
          const usedBytes = usedPages * pageSize
          const usedGB = (usedBytes / (1024 * 1024 * 1024)).toFixed(2)
          const totalGB = (total / (1024 * 1024 * 1024)).toFixed(2)
          const percent = ((usedBytes / total) * 100).toFixed(2)
          
          console.log(`[Memory Debug] Used: ${usedGB} GB / ${totalGB} GB = ${percent}%`)
          
          return Number(percent)
        } catch (error) {
          console.error('[Memory Debug] vm_stat error:', error)
          // Fallback para cálculo simples se vm_stat falhar
          const free = os.freemem()
          const used = total - free
          return Number(((used / total) * 100).toFixed(2))
        }
      }
      
      // Linux e Windows: cálculo normal
      const free = os.freemem()
      const used = total - free
      return Number(((used / total) * 100).toFixed(2))
    },

    [MonitorType.DISK]: () => {
      // Placeholder - implementar lógica real de disco
      return Number((Math.random() * 100).toFixed(2))
    },

    [MonitorType.NETWORK]: () => {
      // Placeholder - implementar lógica real de rede
      return Number((Math.random() * 100).toFixed(2))
    },
  }

  static get(monitorType: MonitorType): MonitorFunction {
    const fn = this.monitorFunctions[monitorType]
    if (!fn) {
      throw new Error(`Monitor type '${monitorType}' not found`)
    }
    return fn
  }

  static isValidMonitorType(type: string): type is MonitorType {
    return Object.values(MonitorType).includes(type as MonitorType)
  }

  static getAvailableMonitors(): MonitorType[] {
    return Object.values(MonitorType)
  }
}
