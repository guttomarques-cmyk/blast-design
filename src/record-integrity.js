// Persistência e sincronização de registros; independente dos módulos técnicos.
export const OFFLINE_QUEUE_KEY = "blast-design-offline-queue";
export const OPERATIONAL_MODULES = Object.freeze([
  "Projetos", "Bancadas", "Perfuração", "Carregamento", "Equipe",
  "Projeto Visual 2D e 3D", "Configurações",
  "Controle de Qualidade da Perfuração", "Comparativo Planejado × Executado",
  "Pós-Detonação", "Sismografia", "Gestão de Custos",
  "Documentos", "Engenharia Inteligente", "Engenharia de Fragmentação", "Topografia e Volumetria 3D", "Pedidos de Serviço"
]);

export function parseRecordList(raw) {
  if (raw == null) return [];
  const value = JSON.parse(raw);
  if (!Array.isArray(value)) throw new Error("Armazenamento local inválido; os dados originais foram preservados.");
  return value;
}

function sameRecord(a, b) {
  return a.ownerId === b.ownerId && a.name === b.name &&
    (a.entity || "") === (b.entity || "") && String(a.id) === String(b.id);
}

export function operationMatches(a, b) {
  if (!sameRecord(a, b)) return false;
  // Operações anteriores a esta versão não possuem operationId.
  return a.operationId || b.operationId
    ? Boolean(a.operationId && a.operationId === b.operationId)
    : a.queuedAt === b.queuedAt && a.action === b.action;
}

export function replacePendingOperation(queue, operation) {
  return [...queue.filter(item => !sameRecord(item, operation)), operation];
}

export function acknowledgeOperation(queue, operation) {
  return queue.filter(item => !operationMatches(item, operation));
}

export function markOperationFailed(queue, operation, reason) {
  return queue.map(item => operationMatches(item, operation)
    ? {...item, lastFailure: reason, lastAttemptAt: new Date().toISOString()} : item);
}

export function makePendingOperation(ownerId, operation) {
  if (!ownerId || !operation.id || !operation.name) throw new Error("Registro ou sessão inválida.");
  return {...operation, ownerId, queuedAt: new Date().toISOString(),
    operationId: globalThis.crypto?.randomUUID?.() || Date.now()+"-"+Math.random().toString(36).slice(2)};
}

export function applyRecordOperation(records, operation) {
  if (operation.action === "delete") return records.filter(item => String(item._id) !== String(operation.id));
  if (operation.action !== "upsert" || !operation.data || String(operation.data._id) !== String(operation.id)) {
    throw new Error("Registro inválido; não foi possível salvar.");
  }
  const result = records.filter(item => String(item._id) !== String(operation.id));
  return [...result, operation.data];
}

export function mergeOperationalRecords(remote, local, pending) {
  const byId = new Map();
  for (const row of remote) if (row?._id) byId.set(String(row._id), row);
  for (const item of local) if (item?._id && !byId.has(String(item._id))) byId.set(String(item._id), item);
  for (const op of pending) {
    if (op.entity) continue;
    if (op.action === "delete") byId.delete(String(op.id));
    else if (op.action === "upsert" && op.data?._id) byId.set(String(op.id), op.data);
  }
  return Array.from(byId.values());
}

// O registro (ou a exclusão) e a fila são confirmados na mesma transação.
export async function persistOperationalChange({storage, recordKey, ownerId, name, action, id, data, demo = false}) {
  if (!OPERATIONAL_MODULES.includes(name)) throw new Error("Módulo de registro não reconhecido.");
  const operation = makePendingOperation(ownerId, {name, action, id, ...(action === "upsert" ? {data} : {})});
  const keys = demo ? [recordKey] : [recordKey, OFFLINE_QUEUE_KEY];
  await storage.updateItems(keys, current => {
    const records = applyRecordOperation(parseRecordList(current[recordKey]), operation);
    const values = {[recordKey]: JSON.stringify(records)};
    if (!demo) values[OFFLINE_QUEUE_KEY] = JSON.stringify(replacePendingOperation(parseRecordList(current[OFFLINE_QUEUE_KEY]), operation));
    return values;
  });
  return {localOnly:demo, queued:!demo, operation};
}

export async function enqueuePendingOperation(storage, ownerId, operation) {
  const item = makePendingOperation(ownerId, operation);
  await storage.updateItems([OFFLINE_QUEUE_KEY], current => ({
    [OFFLINE_QUEUE_KEY]: JSON.stringify(replacePendingOperation(parseRecordList(current[OFFLINE_QUEUE_KEY]), item))
  }));
  return item;
}

export async function updatePendingQueue(storage, transform) {
  await storage.updateItems([OFFLINE_QUEUE_KEY], current => ({
    [OFFLINE_QUEUE_KEY]: JSON.stringify(transform(parseRecordList(current[OFFLINE_QUEUE_KEY])))
  }));
}

// Uma tentativa por conta; a confirmação remove apenas a operação enviada.
// Uma substituição mais recente, ou uma operação de outra conta, é preservada.
export function createQueueSynchronizer({read, acknowledge, fail, send, isOnline, currentOwner, isNetworkError}) {
  const running = new Map();
  return function sync(ownerId) {
    if (!ownerId || !isOnline() || currentOwner() !== ownerId) return Promise.resolve();
    if (running.has(ownerId)) return running.get(ownerId);
    const work = (async () => {
      const attempted = [];
      while (isOnline() && currentOwner() === ownerId) {
        const item = read().find(op => op.ownerId === ownerId && !attempted.some(previous => operationMatches(previous, op)));
        if (!item) break;
        attempted.push(item);
        try {
          await send(item, ownerId);
          await acknowledge(item);
        } catch (error) {
          const network = isNetworkError(error);
          const schema = ["23514", "42P01", "42703", "PGRST204", "PGRST205"].includes(error?.code);
          await fail(item, network ? "connection" : schema ? "schema" : "server");
          if (network) break;
        }
      }
    })();
    running.set(ownerId, work);
    return work.finally(() => { if (running.get(ownerId) === work) running.delete(ownerId); });
  };
}
