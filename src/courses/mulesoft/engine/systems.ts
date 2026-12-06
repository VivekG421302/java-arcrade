// Mock backend systems that Mule flows call with http:request. Learners can switch them down, slow, or make them fail, to watch error handling.
export interface HttpReq { method: string; path: string; query: Record<string, string>; headers: Record<string, string>; body: unknown }
export interface HttpRes { status: number; body: unknown; headers?: Record<string, string> }
export interface Service {
  id: string; name: string; host: string; port: number
  up: boolean; slow: boolean
  /** The next N calls answer 503, then the system recovers by itself (a flaky system). */
  failNext: number
  calls: number
  log: { at: number; method: string; path: string; status: number }[]
  state: Record<string, unknown>
  handle: (req: HttpReq, svc: Service) => HttpRes
}

const CUSTOMERS: Record<string, { id: string; name: string; email: string; tier: string }> = {
  'C-1001': { id: 'C-1001', name: 'Ada Lovelace', email: 'ada@example.com', tier: 'gold' },
  'C-1002': { id: 'C-1002', name: 'Bo Chen', email: 'bo@example.com', tier: 'silver' },
  'C-1003': { id: 'C-1003', name: 'Cy Patel', email: 'cy@example.com', tier: 'bronze' },
}
const STOCK: Record<string, number> = { 'A-1': 12, 'B-2': 3, 'C-3': 0 }
const ORDERS = [
  { id: 'O-1', customerId: 'C-1001', total: 125.5, status: 'PAID' },
  { id: 'O-2', customerId: 'C-1001', total: 40, status: 'PENDING' },
  { id: 'O-3', customerId: 'C-1002', total: 18.75, status: 'PAID' },
]
const notFound = (what: string): HttpRes => ({ status: 404, body: { message: `${what} not found` } })

export function defaultSystems(): Service[] {
  const mk = (id: string, name: string, port: number, handle: Service['handle'], state: Record<string, unknown> = {}): Service =>
    ({ id, name, host: 'localhost', port, up: true, slow: false, failNext: 0, calls: 0, log: [], state, handle })
  return [
    mk('customers-api', 'Customers System API', 8082, (r) => {
      const m = /^\/customers\/([^/]+)$/.exec(r.path)
      if (r.method === 'GET' && m) return CUSTOMERS[m[1]] ? { status: 200, body: CUSTOMERS[m[1]] } : notFound('Customer')
      if (r.method === 'GET' && r.path === '/customers') return { status: 200, body: Object.values(CUSTOMERS) }
      return { status: 404, body: { message: `No route for ${r.method} ${r.path}` } }
    }),
    mk('orders-api', 'Orders System API', 8083, (r, s) => {
      const orders = (s.state.orders as typeof ORDERS) ?? (s.state.orders = ORDERS.map((o) => ({ ...o })))
      if (r.method === 'GET' && r.path === '/orders') { const c = r.query.customerId; return { status: 200, body: c ? orders.filter((o) => o.customerId === c) : orders } }
      const m = /^\/orders\/([^/]+)$/.exec(r.path)
      if (r.method === 'GET' && m) { const o = orders.find((x) => x.id === m[1]); return o ? { status: 200, body: o } : notFound('Order') }
      if (r.method === 'POST' && r.path === '/orders') {
        const b = (r.body && typeof r.body === 'object' ? r.body : {}) as Record<string, unknown>
        if (!b.customerId) return { status: 400, body: { message: 'customerId is required' } }
        const o = { id: `O-${orders.length + 1}`, ...b, status: 'CREATED' } as (typeof ORDERS)[number]
        orders.push(o)
        return { status: 201, body: o }
      }
      return { status: 404, body: { message: `No route for ${r.method} ${r.path}` } }
    }),
    mk('inventory-api', 'Inventory System API', 8084, (r) => {
      const m = /^\/stock\/([^/]+)$/.exec(r.path)
      if (r.method === 'GET' && m) return m[1] in STOCK ? { status: 200, body: { sku: m[1], available: STOCK[m[1]] } } : notFound('SKU')
      return { status: 404, body: { message: `No route for ${r.method} ${r.path}` } }
    }),
    mk('payments-api', 'Payments System API', 8085, (r, s) => {
      if (r.method === 'POST' && r.path === '/payments') {
        const b = (r.body && typeof r.body === 'object' ? r.body : {}) as Record<string, unknown>
        if (typeof b.amount !== 'number' || b.amount <= 0) return { status: 400, body: { message: 'amount must be a positive number' } }
        s.state.n = ((s.state.n as number) ?? 0) + 1
        return { status: 200, body: { id: `P-${s.state.n}`, status: 'APPROVED', amount: b.amount } }
      }
      return { status: 404, body: { message: `No route for ${r.method} ${r.path}` } }
    }),
  ]
}
