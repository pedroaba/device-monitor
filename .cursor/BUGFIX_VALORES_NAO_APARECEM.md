# Bug Fix: Valores dos Monitores Não Apareciam

## 🐛 Problema

Os tray icons mostravam apenas as labels (CPU, MEM, DISK) mas sem os valores numéricos.

## 🔍 Causa Raiz

No arquivo `worker-pool.ts`, linha 141, o método `findTaskById()` procurava a task na **fila** (`this.queue`):

```typescript
private findTaskById(taskId: number): WorkerTask | undefined {
  return this.queue.find((t) => t.taskId === taskId)
}
```

**Problema**: Quando um worker estava disponível, a task era executada imediatamente (linha 161) e **nunca era adicionada à fila**. Resultado:

1. Task criada com callback
2. Worker disponível → executa imediatamente
3. Worker termina e retorna resultado
4. `handleWorkerMessage` tenta encontrar task na fila
5. Task não está na fila → callback não encontrado
6. Valor perdido → tray não atualiza

## ✅ Solução

Adicionei um `Map` para rastrear **todas as tasks ativas** (não apenas as enfileiradas):

### Mudanças:

**1. Adicionado Map de tasks ativas (linha 18)**
```typescript
private activeTasks = new Map<number, WorkerTask>()
```

**2. Salvar task ao executar (linha 172)**
```typescript
private executeTask(state: WorkerState, task: WorkerTask): void {
  state.busy = true
  state.currentTaskId = task.taskId
  
  // Adiciona a task ao mapa de tasks ativas
  this.activeTasks.set(task.taskId, task)
  
  state.worker.postMessage({...})
}
```

**3. Buscar no Map (linha 120)**
```typescript
private handleWorkerMessage(state: WorkerState, msg: any): void {
  if (msg.type === 'result') {
    const taskId = msg.taskId
    const task = this.activeTasks.get(taskId) // Busca no Map
    
    if (task) {
      task.callback(msg.value)  // ✅ Callback encontrado!
      this.activeTasks.delete(taskId)
    }
    
    state.busy = false
    state.currentTaskId = null
    this.processQueue()
  }
}
```

**4. Limpar Map no terminate (linha 196)**
```typescript
terminate(): Promise<void> {
  this.terminated = true
  this.queue = []
  this.activeTasks.clear() // Limpa o Map
  // ...
}
```

## 📊 Fluxo Corrigido

### Antes (❌ Não funcionava)
```
schedule() → worker disponível → executeTask() → [task NÃO salva]
  ↓
worker executa → retorna resultado → handleWorkerMessage()
  ↓
busca task na fila → NÃO ENCONTRA → callback perdido ❌
```

### Depois (✅ Funciona)
```
schedule() → worker disponível → executeTask() → activeTasks.set(taskId, task) ✅
  ↓
worker executa → retorna resultado → handleWorkerMessage()
  ↓
busca task no Map → ENCONTRA → callback(value) ✅ → tray atualiza!
```

## 🧪 Teste

Execute o app:
```bash
npm run dev
```

**Esperado**: Console deve mostrar:
```
Monitor 'cpu' iniciado com intervalo de 1000ms
CPU update: 45.23%
CPU update: 47.81%
Memory update: 62.15%
...
```

E os tray icons devem mostrar:
- `CPU 45%`
- `MEM 62%`
- `DISK 23%`

## 📝 Lições Aprendidas

1. **Diferença entre fila e tasks em execução**: A fila é para tasks esperando, mas tasks em execução também precisam ser rastreadas.

2. **Map vs Array.find()**: Map oferece O(1) lookup, melhor que Array.find() que é O(n).

3. **Lifecycle de tasks**: Uma task tem 3 estados:
   - Enfileirada (`queue`)
   - Em execução (`activeTasks` + worker.busy)
   - Completa (removida do `activeTasks`)

4. **Importância de logs**: Os logs adicionados (`console.log`) ajudam a debugar o fluxo.

## 🔐 Memory Leak Prevention

A solução também previne memory leaks:
- `activeTasks.delete(taskId)` após callback
- `activeTasks.clear()` no terminate
- Warnings quando task não é encontrada

## ✨ Status

✅ Bug corrigido  
✅ Build com sucesso  
✅ TypeScript sem erros  
✅ Pronto para teste
