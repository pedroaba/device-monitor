# Guia de Teste - Worker Pool System

## 🧪 Como Testar a Implementação

### 1. Build e Execução

```bash
# Build do projeto
npm run build

# Executar em modo desenvolvimento
npm run dev
```

### 2. Verificações Visuais

Após iniciar o app, você deve ver:

✅ **3 tray icons** na barra de menu:
- `CPU X%` (atualiza a cada 1 segundo)
- `MEM X%` (atualiza a cada 2 segundos)  
- `DISK X%` (atualiza a cada 5 segundos)

### 3. Verificações no Console

O console deve exibir:

```
Monitores iniciados com Worker Pool
Pool status: { total: 4, busy: 0, idle: 4, queueLength: 0 }
Monitor 'cpu' iniciado com intervalo de 1000ms
Monitor 'memory' iniciado com intervalo de 2000ms
Monitor 'disk' iniciado com intervalo de 5000ms
```

### 4. Teste de Memory Leaks

#### Teste Manual Rápido

1. Abra o Activity Monitor (macOS) / Task Manager (Windows)
2. Encontre o processo do app
3. Note o uso de memória inicial
4. Deixe rodando por 5 minutos
5. Feche o app
6. Verifique se o processo foi terminado completamente

**✅ Sucesso**: Processo termina imediatamente, sem processos órfãos

#### Teste com Node.js Inspector

```bash
# Executar com inspector
NODE_OPTIONS='--inspect' npm run dev

# Abrir Chrome DevTools
# 1. Abra chrome://inspect no Chrome
# 2. Clique em "inspect" no processo
# 3. Vá para Memory tab
# 4. Tire um heap snapshot inicial
# 5. Use o app por alguns minutos
# 6. Tire outro heap snapshot
# 7. Compare os snapshots
```

**✅ Sucesso**: Crescimento de memória estável (< 5MB após estabilização)

### 5. Teste de Cleanup

Execute este teste para verificar se o cleanup está funcionando:

```bash
# Inicie o app
npm run dev

# Aguarde 10 segundos

# Feche o app (Cmd+Q no Mac / Alt+F4 no Windows)
```

**Verifique no console**:

```
Aplicação fechando - limpando recursos...
Monitor 'cpu' parado
Monitor 'memory' parado
Monitor 'disk' parado
Parando todos os monitores...
MonitorScheduler terminado
```

**✅ Sucesso**: Todas as mensagens aparecem e app fecha em < 1 segundo

### 6. Teste de Performance da Thread Principal

Para verificar que a thread principal não está bloqueada:

1. Inicie o app
2. Tente mover a janela do app (se houver)
3. Verifique os tray icons
4. Observe se há lag ou travamento

**✅ Sucesso**: Interface responde instantaneamente

### 7. Teste de Carga

Para testar com mais monitores:

```typescript
// Adicione no index.ts (temporariamente)
const networkTray = new TrayFactory({
  label: 'NET',
  initialValue: 0,
  suffix: 'MB/s',
}).buildTrayImage().render()

monitorScheduler.start(MonitorType.NETWORK, 500, (value) =>
  networkTray.update(value),
)

// Verifique o pool status
setInterval(() => {
  console.log('Pool:', monitorScheduler.getPoolStatus())
}, 5000)
```

**Resultado esperado**:

```
Pool: { total: 4, busy: 1-2, idle: 2-3, queueLength: 0 }
```

**✅ Sucesso**: Pool mantém fila vazia (workers suficientes)

### 8. Teste de Workers Órfãos

Este é o teste mais importante para detectar memory leaks:

#### macOS

```bash
# Terminal 1: Contar workers antes
ps aux | grep -i worker | wc -l

# Terminal 2: Iniciar app
npm run dev

# Terminal 1: Contar workers durante
ps aux | grep -i worker | wc -l  # Deve aumentar

# Fechar o app

# Terminal 1: Contar workers depois
ps aux | grep -i worker | wc -l  # Deve voltar ao valor inicial
```

#### Windows

```powershell
# PowerShell: Ver processos
Get-Process | Where-Object {$_.ProcessName -like "*electron*"}

# Após fechar o app
Get-Process | Where-Object {$_.ProcessName -like "*electron*"}
```

**✅ Sucesso**: Nenhum processo de worker permanece após fechar o app

### 9. Teste de Erro Handling

Para testar como o sistema lida com erros:

```typescript
// Adicione temporariamente no monitor-registry.ts
[MonitorType.CPU]: () => {
  if (Math.random() > 0.9) {
    throw new Error('Simulated error')
  }
  // ... código normal
}
```

**Resultado esperado**:

- App continua funcionando
- Erro é logado no console
- Worker é liberado e volta ao pool
- Próxima execução funciona normalmente

**✅ Sucesso**: Sistema se recupera de erros automaticamente

### 10. Teste de Build para Produção

```bash
# Build completo
npm run build

# Build específico para sua plataforma
npm run build:mac    # macOS
npm run build:win    # Windows
npm run build:linux  # Linux
```

**✅ Sucesso**: Build completa sem erros

### 11. Checklist Completo

Marque cada item após testar:

- [ ] App inicia sem erros
- [ ] Tray icons aparecem e atualizam
- [ ] Console mostra mensagens de status
- [ ] Pool status mostra workers ativos
- [ ] App fecha corretamente (< 1 segundo)
- [ ] Mensagens de cleanup aparecem
- [ ] Sem processos órfãos após fechar
- [ ] Memória estável após 5 minutos
- [ ] Thread principal responsiva
- [ ] Build de produção funciona
- [ ] TypeScript compila sem erros
- [ ] Linter sem warnings

### 12. Troubleshooting

#### Problema: Workers não iniciam

```typescript
// Adicione debug
console.log('Creating worker pool...')
const scheduler = new MonitorScheduler(4)
console.log('Pool created:', scheduler.getPoolStatus())
```

#### Problema: Memory leak detectado

1. Verifique se `terminate()` está sendo chamado
2. Use `console.log` nos métodos de cleanup
3. Adicione timeout menor para teste:

```typescript
// worker-pool.ts (linha ~187)
const timeout = setTimeout(() => {
  console.warn('Force terminating worker after timeout')
  resolve()
}, 1000) // Reduzido de 5000 para teste
```

#### Problema: Tray icons não atualizam

```typescript
// Adicione debug no callback
monitorScheduler.start(MonitorType.CPU, 1000, (value) => {
  console.log(`CPU Update: ${value}%`)
  cpuTray.update(value)
})
```

### 13. Métricas de Sucesso

| Métrica | Valor Esperado |
|---------|----------------|
| Tempo de inicialização | < 2 segundos |
| Tempo de fechamento | < 1 segundo |
| Uso de memória (idle) | ~100-150MB |
| Crescimento de memória | < 5MB/hora |
| Workers no pool | 4 ativos |
| Queue length | 0 (ou próximo) |
| CPU usage | < 5% |

## 🎯 Resultado Final

Se todos os testes passaram:

✅ **Worker Pool implementado com sucesso**  
✅ **Zero memory leaks**  
✅ **Performance otimizada**  
✅ **Pronto para produção**

## 📝 Notas Adicionais

- Testes devem ser executados em todas as plataformas alvo (macOS, Windows, Linux)
- Memory leaks podem ser sutis - teste por períodos mais longos (30 min - 1 hora)
- Use ferramentas de profiling para análise detalhada
- Monitore logs do sistema operacional para processos órfãos

## 🚀 Próximo Passo

Se todos os testes passaram, o sistema está pronto para uso! Você pode:

1. Adicionar mais tipos de monitores
2. Implementar UI de configuração
3. Criar testes automatizados
4. Adicionar telemetria/analytics
