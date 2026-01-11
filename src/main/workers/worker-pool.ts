import { Worker } from 'worker_threads'

interface WorkerTask {
  monitorType: string
  callback: (value: number) => void
  taskId: number
}

interface WorkerState {
  worker: Worker
  busy: boolean
  currentTaskId: number | null
}

export class WorkerPool {
  private workers: WorkerState[] = []
  private queue: WorkerTask[] = []
  private activeTasks = new Map<number, WorkerTask>()
  private nextTaskId = 0
  private terminated = false

  constructor(private size: number = 4) {
    this.createWorkers()
  }

  private createWorkers(): void {
    const workerCode = `
      const { parentPort } = require('worker_threads');
      const os = require('os');

      let lastCpuTimes = null

      // Monitor functions
      const monitors = {
        cpu: () => {
          const cpus = os.cpus()
          
          const totals = cpus.map(cpu => {
            const times = cpu.times
            const total = times.user + times.nice + times.sys + times.irq + times.idle
            return { total, idle: times.idle }
          })

          if (!lastCpuTimes) {
            lastCpuTimes = totals
            return 0 // primeira leitura não tem delta
          }

          let totalDelta = 0
          let idleDelta = 0

          for (let i = 0; i < totals.length; i++) {
            totalDelta += totals[i].total - lastCpuTimes[i].total
            idleDelta += totals[i].idle - lastCpuTimes[i].idle
          }

          lastCpuTimes = totals

          const usage = (1 - idleDelta / totalDelta) * 100
          return Number(usage.toFixed(2))
        },
        
        memory: () => {
          const total = os.totalmem();
          
          if (process.platform === 'darwin') {
            try {
              const { execSync } = require('child_process');
              
              const vmStat = execSync('vm_stat').toString();
              const pageSizeStr = execSync('sysctl -n hw.pagesize').toString().trim();
              const pageSize = Number(pageSizeStr) || 4096;
              
              const readPages = (label) => {
                // Ex: "Pages active:                               123456."
                const re = new RegExp(\`^\${label}:\\\\s+([0-9.,]+)\`, 'm');
                const m = vmStat.match(re);
                if (!m) return 0;
                return parseInt(m[1].replace(/[.,]/g, ''), 10) || 0;
              };
              
              const anonymous =
  readPages('Pages anonymous') || readPages('Anonymous pages') || 0
              const wired = readPages('Pages wired down');
              const compressed = readPages('Pages occupied by compressor');
              
              // Aproxima bem o "Memory Used" do Activity Monitor
              const usedBytes = (anonymous + wired + compressed) * pageSize;
              
              return Number(((usedBytes / total) * 100).toFixed(2));
            } catch {
              const free = os.freemem();
              const used = total - free;
              return Number(((used / total) * 100).toFixed(2));
            }
          }
          
          const free = os.freemem();
          const used = total - free;
          return Number(((used / total) * 100).toFixed(2));
        },
        
        disk: () => {
          // Placeholder - implementar lógica real de disco
          return Number((Math.random() * 100).toFixed(2));
        },
        
        network: () => {
          // Placeholder - implementar lógica real de rede
          return Number((Math.random() * 100).toFixed(2));
        }
      };

      parentPort.on('message', (msg) => {
        if (msg.type === 'execute') {
          const monitorFn = monitors[msg.monitorType];
          
          if (!monitorFn) {
            parentPort.postMessage({
              type: 'error',
              taskId: msg.taskId,
              error: \`Monitor type '\${msg.monitorType}' not found\`
            });
            return;
          }

          try {
            const value = monitorFn();
            parentPort.postMessage({
              type: 'result',
              taskId: msg.taskId,
              value: value
            });
          } catch (error) {
            parentPort.postMessage({
              type: 'error',
              taskId: msg.taskId,
              error: error.message || 'Unknown error'
            });
          }
        }
      });
    `

    for (let i = 0; i < this.size; i++) {
      const worker = new Worker(workerCode, { eval: true })
      const state: WorkerState = {
        worker,
        busy: false,
        currentTaskId: null,
      }

      worker.on('message', (msg) => {
        this.handleWorkerMessage(state, msg)
      })

      worker.on('error', (err) => {
        console.error(`Worker ${i} error:`, err)
        state.busy = false
        state.currentTaskId = null
        this.processQueue()
      })

      worker.on('exit', (code) => {
        if (code !== 0 && !this.terminated) {
          console.error(`Worker ${i} exited with code ${code}`)
        }
      })

      this.workers.push(state)
    }
  }

  private handleWorkerMessage(state: WorkerState, msg: any): void {
    if (msg.type === 'result') {
      // Encontra a tarefa correspondente
      const taskId = msg.taskId
      const task = this.activeTasks.get(taskId)

      if (task) {
        task.callback(msg.value)
        this.activeTasks.delete(taskId)
      } else {
        console.warn(`Task ${taskId} não encontrada nos active tasks`)
      }

      state.busy = false
      state.currentTaskId = null
      this.processQueue()
    } else if (msg.type === 'error') {
      console.error(`Worker error for task ${msg.taskId}:`, msg.error)
      const task = this.activeTasks.get(msg.taskId)
      if (task) {
        this.activeTasks.delete(msg.taskId)
      }
      state.busy = false
      state.currentTaskId = null
      this.processQueue()
    }
  }

  schedule(monitorType: string, callback: (value: number) => void): void {
    if (this.terminated) {
      console.warn('WorkerPool já foi terminado')
      return
    }

    const task: WorkerTask = {
      monitorType,
      callback,
      taskId: this.nextTaskId++,
    }

    // Tenta executar imediatamente se houver worker disponível
    const availableWorker = this.workers.find((w) => !w.busy)

    if (availableWorker) {
      this.executeTask(availableWorker, task)
    } else {
      // Adiciona na fila
      this.queue.push(task)
    }
  }

  private executeTask(state: WorkerState, task: WorkerTask): void {
    state.busy = true
    state.currentTaskId = task.taskId

    // Adiciona a task ao mapa de tasks ativas
    this.activeTasks.set(task.taskId, task)

    state.worker.postMessage({
      type: 'execute',
      monitorType: task.monitorType,
      taskId: task.taskId,
    })
  }

  private processQueue(): void {
    if (this.queue.length === 0) {
      return
    }

    const availableWorker = this.workers.find((w) => !w.busy)
    if (availableWorker) {
      const task = this.queue.shift()
      if (task) {
        this.executeTask(availableWorker, task)
      }
    }
  }

  terminate(): Promise<void> {
    this.terminated = true
    this.queue = []
    this.activeTasks.clear()

    const terminationPromises = this.workers.map((state) => {
      return new Promise<void>((resolve) => {
        const timeout = setTimeout(() => {
          console.warn('Force terminating worker after timeout')
          resolve()
        }, 5000)

        state.worker
          .terminate()
          .then(() => {
            clearTimeout(timeout)
            resolve()
          })
          .catch((err) => {
            console.error('Error terminating worker:', err)
            clearTimeout(timeout)
            resolve()
          })
      })
    })

    return Promise.all(terminationPromises).then(() => {
      this.workers = []
    })
  }

  getPoolStatus(): {
    total: number
    busy: number
    idle: number
    queueLength: number
  } {
    const busy = this.workers.filter((w) => w.busy).length
    return {
      total: this.workers.length,
      busy,
      idle: this.workers.length - busy,
      queueLength: this.queue.length,
    }
  }
}
