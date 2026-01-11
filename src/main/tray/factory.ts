import { nativeImage, Tray } from 'electron'
import { Escape } from '../utils/escape'

type DeviceMonitorTrayOptions = {
  label: string
  suffix?: string
  icon?: string
  initialValue?: number
}

export class TrayFactory {
  private svgTemplate: string | null = null
  private value: number | null = null
  private tray: Tray | null = null

  constructor(private readonly options: DeviceMonitorTrayOptions) {
    this.value = options.initialValue ?? null
  }

  buildTrayImage(): TrayFactory {
    if (this.value === null && this.options.initialValue) {
      this.value = this.options.initialValue
    }

    const { label, suffix } = this.options

    // se for algo tipo "32", centraliza
    const size = 18
    const text = `${label} ${this.value}${suffix ? ` ${suffix}` : ''}`
    const svg = `
    <svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}">
      <rect width="100%" height="100%" fill="transparent"/>
      <text x="50%" y="55%" text-anchor="middle"
        font-family="system-ui, -apple-system"
        font-size="11" font-weight="700"
        fill="white">${Escape.xml(text)}</text>
    </svg>`.trim()

    this.svgTemplate = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`
    return this
  }

  render(): TrayFactory {
    if (!this.svgTemplate) {
      throw new Error('Tray image not built')
    }

    const trayicon = nativeImage.createFromDataURL(this.svgTemplate)
    this.tray = new Tray(trayicon)

    this.tray.setTitle(this.options.label)
    this.tray.setToolTip(this.options.label)
    this.tray.setPressedImage(trayicon)
    this.tray.setImage(trayicon)

    return this
  }

  update(value: number): void {
    // Formata valor para 2 casas decimais
    const formattedValue = Number(value.toFixed(2))
    this.value = formattedValue
    this.buildTrayImage()

    if (this.tray) {
      this.tray.setTitle(
        `${this.options.label} ${formattedValue} ${this.options.suffix ?? ''}`,
      )

      if (this.svgTemplate) {
        this.tray.setImage(nativeImage.createFromDataURL(this.svgTemplate))
      }
    }
  }
}
