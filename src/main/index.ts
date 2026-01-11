import { app } from 'electron'
import { electronApp, optimizer } from '@electron-toolkit/utils'
import { TrayFactory } from './tray/factory'
import { MonitorScheduler } from './workers/monitor-scheduler'
import { MonitorType } from './workers/monitor-registry'

let monitorScheduler: MonitorScheduler | null = null

app.whenReady().then(() => {
  // Set app user model id for windows
  electronApp.setAppUserModelId('com.electron')

  // Default open or close DevTools by F12 in development
  // and ignore CommandOrControl + R in production.
  app.on('browser-window-created', (_, window) => {
    optimizer.watchWindowShortcuts(window)
  })

  // Cria o scheduler com pool de 4 workers
  monitorScheduler = new MonitorScheduler(4)

  // Cria trays
  const cpuTray = new TrayFactory({
    label: 'CPU',
    initialValue: 0,
    suffix: '%',
  })
    .buildTrayImage()
    .render()

  const memoryTray = new TrayFactory({
    label: 'MEM',
    initialValue: 0,
    suffix: '%',
  })
    .buildTrayImage()
    .render()

  const diskTray = new TrayFactory({
    label: 'DISK',
    initialValue: 0,
    suffix: '%',
  })
    .buildTrayImage()
    .render()

  // Inicia monitores com worker pool
  monitorScheduler.start(MonitorType.CPU, 1000, (value) =>
    cpuTray.update(value),
  )
  monitorScheduler.start(MonitorType.MEMORY, 2000, (value) =>
    memoryTray.update(value),
  )
  monitorScheduler.start(MonitorType.DISK, 5000, (value) =>
    diskTray.update(value),
  )

  console.log('Monitores iniciados com Worker Pool')
  console.log('Pool status:', monitorScheduler.getPoolStatus())

  app.on('activate', function () {
    // On macOS it's common to re-create a window in the app when the
    // dock icon is clicked and there are no other windows open.
    if (!monitorScheduler) {
      monitorScheduler = new MonitorScheduler(4)
      monitorScheduler.start(MonitorType.CPU, 1000, (value) =>
        cpuTray.update(value),
      )
      monitorScheduler.start(MonitorType.MEMORY, 2000, (value) =>
        memoryTray.update(value),
      )
      monitorScheduler.start(MonitorType.DISK, 5000, (value) =>
        diskTray.update(value),
      )
    }
  })
})

// Quit when all windows are closed, except on macOS.
app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit()
  }
})

// Cleanup crítico para evitar memory leaks
app.on('before-quit', async () => {
  console.log('Aplicação fechando - limpando recursos...')
  if (monitorScheduler) {
    await monitorScheduler.terminate()
    monitorScheduler = null
  }
})

app.on('will-quit', async () => {
  // Garantia extra de cleanup
  if (monitorScheduler) {
    await monitorScheduler.terminate()
    monitorScheduler = null
  }
})
