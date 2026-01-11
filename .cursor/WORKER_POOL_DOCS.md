# Worker Pool System - Documentação

## Visão Geral

Sistema de monitoramento de recursos usando Worker Pool para evitar sobrecarga na thread principal do Electron.

## Arquitetura

### Componentes

1. **WorkerPool** (`src/main/workers/worker-pool.ts`)
   - Gerencia pool de 4 workers reutilizáveis
   - Usa código inline (eval: true) para evitar problemas de build
   - Implementa fila de tarefas quando todos workers estão ocupados
   - Distribui tarefas via round-robin

2. **MonitorScheduler** (`src/main/workers/monitor-scheduler.ts`)
   - Gerencia intervalos de monitoramento
   - Delega execução para o WorkerPool
   - Permite diferentes intervalos por tipo de monitor
   - Controla lifecycle (start/stop)

3. **MonitorRegistry** (`src/main/workers/monitor-registry.ts`)
   - Registry centralizado de funções de monitoramento
   - Validação de tipos de monitor
   - Funções: CPU, Memory, Disk, Network

## Fluxo de Dados

```
Main Process
    ↓
MonitorScheduler.start('cpu', 1000ms, callback)
    ↓
setInterval(1000ms)
    ↓
WorkerPool.schedule('cpu')
    ↓
Worker Thread (disponível)
    ↓
Executa função de monitoramento CPU
    ↓
Retorna resultado (ex: 45.2%)
    ↓
callback(45.2)
    ↓
Atualiza Tray Icon
```

## Uso

### Inicialização

```typescript
import { MonitorScheduler } from './workers/monitor-scheduler'
import { MonitorType } from './workers/monitor-registry'

const scheduler = new MonitorScheduler(4) // 4 workers no pool

// Inicia monitoramento
scheduler.start(MonitorType.CPU, 1000, (value) => {
  console.log(`CPU: ${value}%`)
})

scheduler.start(MonitorType.MEMORY, 2000, (value) => {
  console.log(`Memory: ${value}%`)
})
```

### Cleanup

```typescript
app.on('before-quit', async () => {
  await scheduler.terminate()
})
```

## Prevenção de Memory Leaks

### Medidas Implementadas

1. **Cleanup no app lifecycle**
   - `before-quit` → chama `scheduler.terminate()`
   - `will-quit` → garantia extra de cleanup

2. **Timeout para terminação forçada**
   - Workers têm 5 segundos para terminar gracefully
   - Após timeout, terminação forçada

3. **Limpeza de intervalos**
   - Todos os `setInterval` são limpos no `stopAll()`
   - Map de monitores é limpo

4. **Terminação de workers**
   - `worker.terminate()` é chamado explicitamente
   - Referências são nullificadas após terminação

5. **Fila é limpa**
   - Tarefas pendentes são descartadas no terminate

## Monitoramento de Status

### Pool Status

```typescript
const status = scheduler.getPoolStatus()
console.log(status)
// {
//   total: 4,
//   busy: 2,
//   idle: 2,
//   queueLength: 0
// }
```

### Monitores Ativos

```typescript
const active = scheduler.getActiveMonitors()
console.log(active)
// ['cpu', 'memory', 'disk']
```

## Vantagens do Worker Pool

1. **Performance**
   - Workers são reutilizados (sem overhead de criação)
   - Monitoramento não bloqueia thread principal
   - Múltiplos monitores executam em paralelo

2. **Escalabilidade**
   - Fácil adicionar novos tipos de monitoramento
   - Pool size ajustável
   - Fila automática para sobrecarga

3. **Manutenibilidade**
   - Código inline (sem problemas de build)
   - Lógica centralizada no registry
   - Testes mais fáceis

4. **Segurança**
   - Cleanup automático
   - Prevenção de memory leaks
   - Isolamento de threads

## Adicionando Novo Monitor

### Passo 1: Adicionar tipo no enum

```typescript
// monitor-registry.ts
export enum MonitorType {
  CPU = 'cpu',
  MEMORY = 'memory',
  DISK = 'disk',
  NETWORK = 'network',
  BATTERY = 'battery', // NOVO
}
```

### Passo 2: Adicionar função no registry

```typescript
// monitor-registry.ts
private static monitorFunctions: Record<string, MonitorFunction> = {
  // ... outros monitores
  [MonitorType.BATTERY]: () => {
    // Lógica de monitoramento de bateria
    return 85.5
  }
}
```

### Passo 3: Adicionar no worker code

```typescript
// worker-pool.ts, dentro de workerCode
const monitors = {
  // ... outros monitores
  battery: () => {
    // Mesma lógica do registry
    return 85.5
  }
}
```

### Passo 4: Usar no main process

```typescript
// index.ts
const batteryTray = new TrayFactory({
  label: 'BAT',
  initialValue: 0,
  suffix: '%',
}).buildTrayImage().render()

scheduler.start(MonitorType.BATTERY, 3000, (value) => 
  batteryTray.update(value)
)
```

## Troubleshooting

### Workers não estão executando

- Verifique se `scheduler.terminate()` não foi chamado
- Confira se há erros no console
- Use `getPoolStatus()` para verificar estado

### Memory usage crescente

- Verifique se `terminate()` está sendo chamado no quit
- Confirme que todos os intervalos estão sendo limpos
- Use Node.js profiler para investigar leaks

### Performance lenta

- Aumente o pool size no constructor
- Reduza frequência dos intervalos
- Otimize as funções de monitoramento

## Testes

### Teste Manual

1. Inicie a aplicação: `npm run dev`
2. Observe os tray icons atualizando
3. Verifique console para mensagens de status
4. Feche a aplicação e verifique cleanup

### Verificar Memory Leaks

```bash
# Usar Node.js --inspect
NODE_OPTIONS='--inspect' npm run dev

# Abrir Chrome DevTools
# chrome://inspect
# Fazer heap snapshot antes e depois de fechar app
```

## Configurações Recomendadas

### Pool Size

- **4 workers**: Ideal para 3-5 monitores
- **2 workers**: Suficiente para 1-2 monitores
- **8 workers**: Para mais de 6 monitores

### Intervalos

- **CPU**: 1000ms (1 segundo)
- **Memory**: 2000ms (2 segundos)
- **Disk**: 5000ms (5 segundos)
- **Network**: 1000ms (1 segundo)

## Notas Importantes

1. **Código Inline**: Workers usam `eval: true` para executar código inline, evitando problemas com bundling do Electron-Vite.

2. **Serialização**: Apenas dados JSON-serializáveis podem ser trocados entre threads (números, strings, objetos simples).

3. **Contexto Isolado**: Workers não têm acesso direto ao DOM, Electron APIs principais, ou variáveis globais.

4. **Performance**: Operações de I/O pesadas (disco, rede) devem usar APIs assíncronas no worker.

## Referências

- [Node.js Worker Threads](https://nodejs.org/api/worker_threads.html)
- [Electron Main Process](https://www.electronjs.org/docs/latest/tutorial/process-model)
- [Memory Leak Prevention](https://nodejs.org/en/docs/guides/simple-profiling/)
