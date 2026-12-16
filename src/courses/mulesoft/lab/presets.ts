export interface Preset { name: string; method: string; path: string; query?: string; headers?: string; body?: string }
const J = 'Content-Type: application/json'
export const PRESETS: Record<string, Preset[]> = {
  'hello-mule': [{ name: 'GET /hello', method: 'GET', path: '/hello' }],
  greetings: [
    { name: 'English (default)', method: 'GET', path: '/greetings/Asha' },
    { name: 'Hindi', method: 'GET', path: '/greetings/Asha', query: 'lang=hi' },
    { name: 'Unsupported language', method: 'GET', path: '/greetings/Asha', query: 'lang=xx' },
  ],
  'order-summary': [
    { name: 'Order with two items', method: 'POST', path: '/orders/summary', headers: J, body: '{\n  "id": "O-9",\n  "items": [\n    { "sku": "A", "qty": 2, "price": 10 },\n    { "sku": "B", "qty": 1, "price": 5.5 }\n  ]\n}' },
    { name: 'Order without items', method: 'POST', path: '/orders/summary', headers: J, body: '{ "id": "O-10" }' },
  ],
  'customer-profile': [
    { name: 'Known customer', method: 'GET', path: '/customers/C-1001/profile' },
    { name: 'Unknown customer', method: 'GET', path: '/customers/C-9/profile' },
  ],
  'handler-order': [
    { name: 'Known customer', method: 'GET', path: '/customers/C-1001/profile' },
    { name: 'Unknown customer', method: 'GET', path: '/customers/C-9/profile' },
  ],
  'customer-360': [{ name: 'Customer 360', method: 'GET', path: '/customers/C-1001/360' }],
  'order-intake': [
    { name: 'New order, key k-1', method: 'POST', path: '/orders', headers: `${J}\nIdempotency-Key: k-1`, body: '{ "customerId": "C-1001", "total": 10 }' },
    { name: 'New order, key k-2', method: 'POST', path: '/orders', headers: `${J}\nIdempotency-Key: k-2`, body: '{ "customerId": "C-1001", "total": 10 }' },
  ],
  'csv-importer': [],
  'csv-batch': [],
  'cloudhub-cli': [],
  'apikit-contract': [
    { name: 'Open orders (valid)', method: 'GET', path: '/api/orders', query: 'status=open' },
    { name: 'Create an order (valid)', method: 'POST', path: '/api/orders', headers: J, body: '{ "item": "pen" }' },
    { name: 'No status (400)', method: 'GET', path: '/api/orders' },
    { name: 'Unknown resource (404)', method: 'GET', path: '/api/customers' },
    { name: 'DELETE (405)', method: 'DELETE', path: '/api/orders' },
    { name: 'Not JSON (415)', method: 'POST', path: '/api/orders', headers: 'Content-Type: text/plain', body: 'item=pen' },
    { name: 'Refunds, no flow (501)', method: 'GET', path: '/api/refunds' },
  ],
  'flaky-payments': [{ name: 'Pay 10', method: 'POST', path: '/pay', headers: J, body: '{ "amount": 10 }' }],  'reliable-intake': [{ name: 'Publish a good order', method: 'POST', path: '/orders', headers: J, body: '{ "customerId": "C-1001", "total": 25 }' }, { name: 'Publish an order without customerId', method: 'POST', path: '/orders', headers: J, body: '{ "total": 5 }' }],
  'poison-message': [{ name: 'Publish a good order', method: 'POST', path: '/orders', headers: J, body: '{ "customerId": "C-1001", "total": 25 }' }, { name: 'Publish an order without customerId', method: 'POST', path: '/orders', headers: J, body: '{ "total": 5 }' }],
  'idempotent-consumer': [{ name: 'Publish an order (message id m-1)', method: 'POST', path: '/orders', headers: `${J}\nx-message-id: m-1`, body: '{ "customerId": "C-1001", "total": 25 }' }],
  'protect-api': [{ name: 'GET /orders', method: 'GET', path: '/orders' }],
  'wrong-api-id': [{ name: 'GET /orders', method: 'GET', path: '/orders' }],
  'rate-limit-tiers': [{ name: 'GET /orders', method: 'GET', path: '/orders' }],
  'sql-injection': [
    { name: 'A normal name', method: 'GET', path: '/customers', query: 'name=Asha' },
    { name: 'The attack', method: 'GET', path: '/customers', query: "name=x'%20OR%20'1'%3D'1" },
    { name: 'A name with an apostrophe', method: 'GET', path: '/customers', query: "name=O'Brien" },
  ],
  'idempotent-insert': [
    { name: 'New customer 101', method: 'POST', path: '/customers', headers: J, body: '{ \"id\": 101, \"name\": \"Meera\" }' },
    { name: 'Existing customer 100, another name', method: 'POST', path: '/customers', headers: J, body: '{ \"id\": 100, \"name\": \"Someone else\" }' },
  ],
}
