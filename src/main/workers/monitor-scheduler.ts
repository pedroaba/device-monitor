import { WorkerPool } from './worker-pool'
import { MonitorRegistry, MonitorType } from './monitor-registry'

export type MonitorCallback = (value: number) => void

interface ScheduledMonitor {
  monitorType: MonitorType
  interval: number
  callback: MonitorCallback
  intervalId: NodeJS.Timeout
}

export class MonitorScheduler {
  private pool: WorkerPool
  private scheduledMonitors = new Map<MonitorType, ScheduledMonitor>()

  constructor(poolSize: number = 4) {
    this.pool = new WorkerPool(poolSize)
  }

  start(
    monitorType: MonitorType | string,
    interval: number,
    callback: MonitorCallback,
  ): void {
    // Valida o tipo de monitor
    if (!MonitorRegistry.isValidMonitorType(monitorType)) {
      console.error(`Tipo de monitor inválido: ${monitorType}`)
      return
    }

    const type = monitorType as MonitorType

    // Evita duplicação
    if (this.scheduledMonitors.has(type)) {
      console.warn(`Monitor '${type}' já está rodando`)
      return
    }

    // Executa imediatamente
    this.executeMonitor(type, callback)

    // Agenda execuções periódicas
    const intervalId = setInterval(() => {
      this.executeMonitor(type, callback)
    }, interval)

    // Armazena o agendamento
    this.scheduledMonitors.set(type, {
      monitorType: type,
      interval,
      callback,
      intervalId,
    })

    console.log(`Monitor '${type}' iniciado com intervalo de ${interval}ms`)
  }

  private executeMonitor(
    monitorType: MonitorType,
    callback: MonitorCallback,
  ): void {
    this.pool.schedule(monitorType, (value) => {
      callback(value)
    })
  }

  stop(monitorType: MonitorType): void {
    const scheduled = this.scheduledMonitors.get(monitorType)
    if (!scheduled) {
      console.warn(`Monitor '${monitorType}' não está rodando`)
      return
    }

    clearInterval(scheduled.intervalId)
    this.scheduledMonitors.delete(monitorType)
    console.log(`Monitor '${monitorType}' parado`)
  }

  stopAll(): void {
    console.log('Parando todos os monitores...')
    this.scheduledMonitors.forEach((scheduled) => {
      clearInterval(scheduled.intervalId)
    })
    this.scheduledMonitors.clear()
  }

  async terminate(): Promise<void> {
    this.stopAll()
    await this.pool.terminate()
    console.log('MonitorScheduler terminado')
  }

  isRunning(monitorType: MonitorType): boolean {
    return this.scheduledMonitors.has(monitorType)
  }

  getActiveMonitors(): MonitorType[] {
    return Array.from(this.scheduledMonitors.keys())
  }

  getPoolStatus(): {
    total: number
    busy: number
    idle: number
    queueLength: number
  } {
    return this.pool.getPoolStatus()
  }
}
